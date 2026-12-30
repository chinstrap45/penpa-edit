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

        const link = readParams(urlParam);

        // Decrypt puzzle data
        const hash = PenpaProgress.getHash(link.p);
        let local_data = await PenpaProgress.tryLoad(hash);

        if (local_data && local_data.includes('&p=')) {
            // This is to account for old links and new links together
            var url;
            if (local_data.includes("#")) {
                url = local_data.split('#')[1];
            } else {
                url = local_data.split('?')[1];
            }
            await load(url, 'localstorage', link.p); // caneff: awaited so bootFailed sees a failure
        } else {
            await load(urlParam);
        }
    } else {
        create();
    }
}

// caneff: with no closing animation a popup raised in this same task is gone before it is ever painted
function closePopupNow() {
    const popup = Swal.getPopup();
    if (popup) {
        popup.style.animation = 'none';
        Swal.close();
    }
}

// caneff: the solve UI answers a failed link with its paste page, so no popup and none of Penpa+'s page may stay
function dropFailedLink(error) {
    console.warn('engine: the link did not load', error);
    closePopupNow();
    document.body.classList.add('engine-no-puzzle');
}

function bootFailed(e) {
    try {
        errorMsg(PenpaText.get('link_load_failed') + "<br>" + DOMPurify.sanitize(String(e)));
        boot_parameters(); // caneff: the failed link left its own grid type's defaults, which create would read
        create(); // caneff: the blank board Penpa+'s own handlers need
    } finally {
        if (window.solvePage) { // caneff: the built pages alone have a paste page
            dropFailedLink(e);
        }
    }
}

function boot_parameters() {
    UserSettings.gridtype = "square";
    UserSettings.displaysize = 38;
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
        const link = readParams(urlstring);
        const hash = PenpaProgress.getHash(link.p);

        // Decrypt puzzle data
        let local_data = await PenpaProgress.tryLoad(hash);

        if (local_data && local_data.includes('&p=')) {
            // This is to account for old links and new links together
            load(
                PenpaIO.getPuzzleDataFromUrl(local_data),
                'localstorage',
                link.p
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

// caneff: the parameters of a link's data. A value ends at its next `=`: `p` is also the key its progress is saved under.
function readParams(urlParam) {
    const params = {};
    for (const item of urlParam.split('&')) {
        const [name, value] = item.split('=');
        params[name] = value;
    }
    return params;
}

function decodeLink(p) {
    let rtext = decrypt_data(p);

    // Do all the compression substitutions in reverse to decompress. This is because the first entry escapes strings
    // that contain possibly-valid substitutions, and so we do all the normal substitutions before we unescape.
    for (let i = COMPRESS_SUB.length - 1; i >= 0; i--)
        rtext = rtext.split(COMPRESS_SUB[i][1]).join(COMPRESS_SUB[i][0]);

    return rtext.split("\n");
}

// caneff: each step reads what the ones before it set, so their order is part of the format
async function load(urlParam, type = 'url', origurl = null) {
    const link = readParams(urlParam);

    if (link.p && link.p.substring(0, 4) === 'http') {
        create();
        import_url(link.p);
        return;
    }

    const rtext = decodeLink(link.p);
    if (!isNaN(rtext[0][0])) {
        loadver1(link, rtext)
        return;
    }
    const header = rtext[0].split(',');

    buildBoard(header, rtext[1]);
    restoreTitle(header);
    UserSettings.loadFromCookies("others");
    restoreOptions(header);
    restoreBoardFields(header, rtext);
    const centerlist = readCenterList(rtext[5]);
    setGenre(rtext[17]);

    const solvedup = link.m === "edit" && link.l === "solvedup"; // Basically clone of solve mode
    if (link.m === "edit") {
        restoreEditMarks(rtext, centerlist);
    } else if (link.m === "solve") {
        restoreSolveMarks(rtext, centerlist);
    }
    if (solvedup) {
        set_solvemode();
    }
    if (solvedup || link.m === "solve") {
        restoreAnswer(link.a);
        startTimer(solvedup ? rtext[7] : null);
    }
    restoreAnswerCheck(link.m, solvedup, rtext);

    drawBoard(rtext[13]);
    restoreModes(link.m, rtext);
    restoreTheme(rtext[12]);

    // Save the Puzzle URL info - used as unique id for cache saving of progress
    pu.url = origurl || link.p;

    const replaying = Boolean(link.r) && !link.r.includes("penpaerror");
    if (!replaying && (link.m === "solve" || link.l === "solvedup") && type != "localstorage") {
        await restoreProgress();
    }
    if (replaying) {
        startReplay(link.r);
    }

    // Make sure we start a new group
    // caneff: make_class restarts the counter at 0, so it must pass the group ids the loaded stacks already hold
    pu.undoredo_counter = largest_undo_group() + 1;

    // Make any backwards compatibility updates to the data we need for format changes
    pu.load_compat_fixes();
}

function buildBoard(header, spaces) {
    // load default settings
    UserSettings.gridtype = header[0];
    UserSettings.displaysize = header[3];

    const parsedSpaces = JSON.parse(spaces);
    const form = {
        size1: parseInt(header[1], 10),
        size2: parseInt(header[2], 10),
        space: [0, 1, 2, 3].map(i => parseInt(parsedSpaces[i], 10)),
        sudoku: [11, 12, 13, 14].map(i => Number(header[i] === "1")),
        // Penpa+'s defaults, for a Penrose link with no such field
        rotational: 0,
        variation: 0.1
    };
    if (UserSettings.gridtype == "penrose_P3") {
        if (header[11]) {
            form.rotational = parseInt(header[11], 10);
        }
        if (header[12]) {
            form.variation = parseFloat(header[12]);
        }
    }
    make_class(header[0], form, 'url');
}

// The title, author and source
function restoreTitle(header) {
    if (header[15]) {
        let ptitle = header[15].replace(/^Title\:\s/, '');
        if (ptitle !== "Title: ") {
            // caneff: the field holds the text as typed; the page shows it with textContent
            pu.share_info.title = HEADER_TEXT.line.decode(ptitle);
        }
    }
    if (header[16]) {
        let pauthor = header[16].replace(/^Author\:\s/, '');
        if (pauthor != "") {
            pu.share_info.author = HEADER_TEXT.line.decode(pauthor);
        }
    }
    if (header[17] && header[17] !== "") {
        const source = HEADER_TEXT.line.decode(header[17]); // caneff: it reaches only a field value and an href attribute, never HTML
        set_source_href(document.getElementById("puzzlesourcelink"), source);
        document.getElementById("puzzlesource").innerHTML = "Source";
        pu.share_info.source = source;
    }

    update_title();
}

// The rules and the header's options, over what the cookies hold
function restoreOptions(header) {
    if (header[18] && header[18] !== "") {
        document.getElementById("puzzlerules")?.classList.add("rules-present");
        // caneff: the field holds the text as typed; pu.rules is its HTML form for display
        let rules_text = HEADER_TEXT.rules.decode(header[18]);
        pu.rules = header_text_to_html(rules_text);
        document.getElementById("ruletext").innerHTML = pu.rules;
        pu.share_info.rules = rules_text;
    }

    // Border button status
    if (header[19]) {
        // to address mixed versions where the stored value was ON and OFF/ "1" and "2"
        if (header[19] === "ON" || header[19] === "1") {
            UserSettings.draw_edges = true;
        }

        if (header[19] === "OFF" || header[19] === "2") {
            UserSettings.draw_edges = false;
        }
    }

    // multisolution status
    if (header[20] && header[20] === "true") {
        pu.multisolution = true;
    }

    // Background image data
    if (header[21]) {
        let data = decrypt_data(header[21])
        pu.bg_image_data = JSON.parse(data);
        pu.update_bg_image_url(pu.bg_image_data.url ?? '');
    }
}

function restoreBoardFields(header, rtext) {
    // version save
    if (rtext[10]) {
        pu.version = JSON.parse(rtext[10]);
    } else {
        pu.version = [0, 0, 0]; // To handle all the old links
    }

    // custom answer check message // Moving earlier to set the value before check_solution is called for first time
    if (rtext[18] && rtext[18] !== "") {
        const custom_message = HEADER_TEXT.rules.decode(rtext[18]); // caneff: a line break comes back as one
        if (custom_message != "false") {
            pu.share_info.message = custom_message;
        }
    }

    pu.theta = parseInt(header[4]);
    pu.reflect[0] = parseInt(header[5]);
    pu.reflect[1] = parseInt(header[6]);

    pu.canvasx = parseInt(header[7]);
    pu.canvasy = parseInt(header[8]);
    pu.width_c = pu.canvasx / header[3];
    pu.height_c = pu.canvasy / header[3]; // When updating newgrid, use width_c with canvasxyupdate, so record it.
    pu.center_n = parseInt(header[9]);
    pu.center_n0 = parseInt(header[10]);

    // Tab settings
    if (rtext[6]) {
        pu.tab_set = JSON.parse(rtext[6]);
    }
}

// The link holds each cell of the list as its difference from the one before.
function readCenterList(line) {
    let centerlist = JSON.parse(line);

    // workaround for incorrectly encoded empty centerlist
    if (centerlist[0] == null) {
        centerlist = [];
    }

    for (let i = 1; i < centerlist.length; i++) {
        centerlist[i] = (centerlist[i - 1] + centerlist[i]);
    }
    return centerlist;
}

// caneff: the genre an old link's title names, for a puzzle whose setter tagged none
function guessGenre(title) {
    const words = title.match(/([^\x00-\x7F]|\w)+/g)?.map(word => word.toLowerCase()) ?? [];
    const sudoku = words.indexOf("sudoku");
    const before_sudoku = ["arrow", "thermo", "even", "consecutive", "killer", "nonconsecutive"];

    if (sudoku === 0) {
        return "classic";
    }
    if ((sudoku === 1 || sudoku === 2) && before_sudoku.includes(words[0])) {
        if (words[0] === "consecutive") {
            return { pairs: "consecutivepairs", clone: "classic" }[words[1]] ?? "consecutive";
        }
        return words[0] === "nonconsecutive" ? "nonconsecutive" : "classic";
    }
    if (words[0] === "star" && words[1] === "battle") {
        return "starbattle";
    }
    if (words[0] === "spiral" && words[1] === "galaxies") {
        return "spiralgalaxies";
    }
    return ["tomtom", "fillomino", "pentominous", "araf"].find(genre => genre === words[0]);
}

function setGenre(tags_line) {
    // Populate and set genre tags
    if (tags_line) {
        pu.user_tags = JSON.parse(tags_line);
    }

    // Detect tag using title information if author did not define tags
    // This is to add tags for the previously created URLs
    if (pu.user_tags.length === 0) {
        const genre = guessGenre(pu.share_info.title);
        if (genre) {
            pu.user_tags[0] = genre;
        }
    }

    set_genre_tags(pu.user_tags, 'load');

    // Set some genre specific settings
    if (pu.user_tags.includes("alphabet")) {
        UserSettings.shortcuts_enabled = false;
    }
}

function reviveStack(entries) {
    const stack = new Stack();
    stack.set(entries);
    return stack;
}

// Because class cannot be copied, its set in different way
function reviveHistory(layers) {
    for (const layer of layers) {
        for (const name of ["command_redo", "command_undo", "command_replay"]) {
            const saved = pu[layer][name];
            pu[layer][name] = reviveStack(typeof saved != "undefined" ? saved.__a : []);
        }
    }
}

// A layer of marks as a link holds it. Not sure yet, why one can lack its polygon list.
function readLayer(line) {
    const layer = JSON.parse(line);
    if (!layer.polygon) {
        layer.polygon = [];
    }
    return layer;
}

// The setter's own modes, both layers and their colours
function restoreEditMarks(rtext, centerlist) {
    const mode = JSON.parse(rtext[2]);
    for (const i in mode) {
        if (typeof mode[i] === 'object') {
            for (const j in mode[i]) {
                pu.mode[i][j] = mode[i][j];
            }
        }
    }
    pu.pu_q = readLayer(rtext[3]);
    pu.pu_a = readLayer(rtext[4]);
    if (rtext[14]) {
        pu.pu_q_col = readLayer(rtext[14]);
        pu.pu_a_col = readLayer(rtext[15]);
    }
    pu.centerlist = centerlist;
    reviveHistory(["pu_q", "pu_a", "pu_q_col", "pu_a_col"]);
}

// Solve mode, with the problem layer and its colours
function restoreSolveMarks(rtext, centerlist) {
    set_solvemode()

    // mode initialization
    pu.mode.grid = JSON.parse(rtext[2].split('~')[0]);
    pu.mode_set("surface", 'new', true);
    pu.pu_q = readLayer(rtext[3]);
    if (rtext[14]) {
        pu.pu_q_col = readLayer(rtext[14]);
    }
    pu.centerlist = centerlist;
    reviveHistory(["pu_q", "pu_q_col"]);
}

function restoreAnswer(answer) {
    // Decrypt a
    if (answer) {
        const atext = decrypt_data(answer);
        pu.solution = pu.multisolution ? JSON.parse(atext) : atext;
    }
}

// caneff: `saved` is an elapsed time, `days:hours:minutes:seconds:tenths` or without the days; anything else starts at zero
function startTimer(saved) {
    const units = ['days', 'hours', 'minutes', 'seconds', 'secondTenths'];
    const parts = saved === null ? [] : saved.split(":");
    const options = { precision: 'secondTenths' };
    if (parts.length === 4 || parts.length === 5) { // added "days" precision in the recent update
        sw_timer.stop(); // stop previously running timer and start with stored starting time
        options.startValues = Object.fromEntries(units.slice(-parts.length).map((unit, i) => [unit, parseInt(parts[i])]));
    }
    sw_timer.start(options);
}

function restoreAnswerCheck(m, solvedup, rtext) {
    // set the answer check settings; a solvedup link's timer line stands before them
    const line = rtext[solvedup ? 8 : 7];
    if ((m === "edit" || m === "solve") && line) {
        pu.load_answer_check(false, JSON.parse(line));
    }
    if ((solvedup || m === "solve") && rtext[9] && rtext[9].indexOf("comp") !== -1) { // Competitive mode
        set_contestmode();
    }
    // answerchecking settings for "OR"
    if (rtext[16] && rtext[16] !== "") { // for some reason old links had 16th entry as empty
        pu.load_answer_check(true, JSON.parse(rtext[16]));
    }
}

function drawBoard(custom_color) {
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

    // custom color
    if (custom_color) {
        let parsedValue = JSON.parse(custom_color);
        if (parsedValue === "true" || parsedValue === 1) {
            UserSettings.custom_colors_on = true;
        }
    }
}

// The submode and style settings
function restoreModes(m, rtext) {
    if (rtext[11]) {
        pu.mode = JSON.parse(rtext[11]);
        if (m === "solve") {
            pu.mode.qa = "pu_a";
        }
    }

    pu.mode_qa(pu.mode.qa); //include redraw
    if (m === "solve") {
        // Saving the solve mode
        const rtext_mode = rtext[2].split('~');
        pu.mode.grid = JSON.parse(rtext_mode[0]);
        if (rtext_mode[1]) {
            const amode = JSON.parse(rtext_mode[1]);
            if (amode != "board" && amode != "cage" && amode != "special") { // Excluding the mode which are not part of answer mode
                pu.mode[pu.mode.qa].edit_mode = amode;
                pu.mode[pu.mode.qa][amode] = JSON.parse(rtext_mode[2]);
            }
        }
    }

    pu.mode_set(pu.mode[pu.mode.qa].edit_mode, 'url'); //includes redraw
}

function restoreTheme(line) {
    if (line) {
        const view_settings = JSON.parse(line).split("|");

        if (view_settings[0] === 'dark') {
            UserSettings.color_theme = THEME_DARK;
        }
    }
}

// check for local progress
async function restoreProgress() {
    const local_data = await PenpaProgress.tryLoad(PenpaProgress.getHash(pu.url));
    if (!local_data) {
        return;
    }
    const local_copy = JSON.parse(decrypt_data(local_data));
    const layers = ["pu_q", "pu_a", "pu_q_col", "pu_a_col"];
    for (const layer of layers) {
        pu[layer] = local_copy[layer];
    }
    reviveHistory(layers);
    pu.redraw();

    if (local_copy.timer) {
        const puzzle_solved = sw_timer.isPaused();
        startTimer(local_copy.timer);
        if (puzzle_solved) {
            sw_timer.pause();
        }
    }
}

function startReplay(replay) {
    // Decrypt Replay
    const rstr = decrypt_data(replay);
    pu.replay = true; // flag used to block mouse event on the grid
    pu[pu.mode.qa].command_redo = reviveStack(JSON.parse(rstr));

    // set the mode to surface, so that no cursor is shown
    pu.mode_set("surface"); //include redraw

    sw_timer.reset();
    pu.undoredo_disable = true;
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
