const MAX_EXPORT_LENGTH = 7360;

class Point {
    constructor(x, y, type, adjacent, surround, use, neighbor = [], adjacent_dia = [], type2 = 0, index = null, edge_to_vertex = []) {
        this.x = x;
        this.y = y;
        this.type = type;
        this.type2 = type2;
        this.adjacent = adjacent;
        this.adjacent_dia = adjacent_dia;
        this.surround = surround;
        this.neighbor = neighbor;
        this.edge_to_vertex = edge_to_vertex;
        this.use = use;
        this.index = index;
    }
}

class Stack {
    constructor() {
        this.__a = [];
    }

    set(list) {
        this.__a = list;
    }

    push(o) {
        // [SG] Removing the limit condition by commenting this
        // if (this.__a.length > 5000) {
        //     this.__a.shift();
        // }
        this.__a.push(o);
    }

    pop() {
        if (this.__a.length > 0) {
            return this.__a.pop();
        }
        return null;
    }

    size() {
        return this.__a.length;
    }

    toString() {
        return '[' + this.__a.join(',') + ']';
    }
}

const COPY_PROPS = ['number', 'symbol', 'surface', 'line', 'lineE'];

// List of substitutions to make in the puzzle JSON data structure to compress/decompress
// it. Strings like "grid" get substituted with a string like zG (no quotes). The
// first entry is to escape every 'z' character in the puzzle data structure, so that
// e.g. a puzzle with zG written in a cell doesn't have that text replaced with "grid",
// which completely breaks the decompression by adding quotes and making the JSON invalid.
// Instead zG gets replaced by zZG when compressing, so any text entered into a puzzle
// can't spuriously trigger one of the other substitutions.
COMPRESS_SUB = [
    ["z", "zZ"],
    ["\"qa\"", "z9"],
    ["\"pu_q\"", "zQ"],
    ["\"pu_a\"", "zA"],
    ["\"grid\"", "zG"],
    ["\"edit_mode\"", "zM"],
    ["\"surface\"", "zS"],
    ["\"line\"", "zL"],
    ["\"lineE\"", "zE"],
    ["\"wall\"", "zW"],
    ["\"cage\"", "zC"],
    ["\"number\"", "zN"],
    ["\"symbol\"", "zY"],
    ["\"special\"", "zP"],
    ["\"board\"", "zB"],
    ["\"command_redo\"", "zR"],
    ["\"command_undo\"", "zU"],
    ["\"command_replay\"", "z8"],
    ["\"numberS\"", "z1"],
    ["\"freeline\"", "zF"],
    ["\"freelineE\"", "z2"],
    ["\"thermo\"", "zT"],
    ["\"arrows\"", "z3"],
    ["\"direction\"", "zD"],
    ["\"squareframe\"", "z0"],
    ["\"polygon\"", "z5"],
    ["\"deletelineE\"", "z4"],
    ["\"killercages\"", "z6"],
    ["\"nobulbthermo\"", "z7"],
    ["\"__a\"", "z_"],
    ["null", "zO"],
];

const LINEDIR_EDGE_PRESSED = 57; // caneff: drawing_mode while a right press on an edge is neither a click nor a stroke yet (#768)

class Puzzle {
    // caneff: the boxes of the answer check, `sol_*` for One answer and `sol_or_*` for Several answers, in the order of Penpa+'s table,
    // which a link's JSON and a Several answers solution follow (#916)
    static ANSWER_CHECK_BOXES = [
        'sol_surface_exact', 'sol_or_surface_exact', 'sol_surface', 'sol_or_surface', 'sol_number', 'sol_or_number',
        'sol_loopline_exact', 'sol_loopline', 'sol_ignoreloopline', 'sol_or_loopline_exact', 'sol_or_loopline',
        'sol_loopedge_exact', 'sol_loopedge', 'sol_ignoreborder', 'sol_or_loopedge_exact', 'sol_or_loopedge',
        'sol_wall', 'sol_or_wall', 'sol_square', 'sol_or_square', 'sol_circle', 'sol_or_circle', 'sol_tri',
        'sol_or_tri', 'sol_arrow', 'sol_or_arrow', 'sol_math', 'sol_or_math', 'sol_battleship', 'sol_or_battleship',
        'sol_tent', 'sol_or_tent', 'sol_star', 'sol_or_star', 'sol_akari', 'sol_or_akari', 'sol_mine', 'sol_or_mine'
    ];

    static HISTORY = ["command_redo", "command_undo"]; // caneff: a layer's undo history (#922)

    // caneff: the symbols an answer reads: its box, Penpa+'s name, the values that count and the letter One answer tags it with (#921)
    static ANSWER_SYMBOLS = [
        ["circle", "circle_M", v => v >= 1 && v <= 2, "A"],
        ["tri", "tri", v => v >= 1 && v <= 4, "B"],
        ["arrow", "arrow_S", v => v >= 1 && v <= 8, "C"],
        ["battleship", "battleship_B", v => v >= 1 && v <= 6, "D"],
        ["battleship", "battleship_B+", v => v >= 1 && v <= 4, "D+"],
        ["star", "star", v => v >= 1 && v <= 3, "E"],
        ["tent", "tents", v => v === 2, "F"],
        ["math", "math", v => v === 2 || v === 3, "G"],
        ["math", "math_G", v => v === 2 || v === 3, "G"],
        ["akari", "sun_moon", v => v === 3, "H"],
        ["mine", "sun_moon", v => v === 4 || v === 5, "I"]
    ];

    // caneff: what a page supplies the engine (#1002): `connect(puzzle)` sets the settings' fields on a new puzzle and listens for
    // its copy, cut and paste; `handSettings(puzzle)` sets the fields again on a puzzle that is put back; `newCanvas()`; `showPanel(shown)`. The settings code keeps the open puzzle's fields up to date.
    static host = null;

    constructor(gridtype) {
        this.gridtype = gridtype;
        this.resol = 2.5; //window.devicePixelRatio || 1;
        this.canvasx = 0; //predefine
        this.canvasy = 0; //predefine
        this.center_n = 0;
        this.center_n0 = 0;
        this.margin = 6;

        // Background image properties
        this.bg_image = null;
        this.bg_image_data = {
            url: null,
            x: 0,
            y: 0,
            width: undefined,
            height: undefined,
            opacity: 100,
            foreground: true,
            mask_white: true,
        };
        this.bg_image_canvas = null;
        // caneff: the settings the engine reads and the board canvas become fields here, and the page's listeners are added (#1002, #924)
        Puzzle.host.connect(this);
        // caneff: the cell size the puzzle came with, which bg_image_data's x, y, width and height are in (#874, #883)
        this.link_size = Number(this.displaysize);

        // Drawing position
        this.mouse_mode = "";
        this.mouse_click = 0; // 0 for left, 2 for right
        this.mouse_click_last = 0; // 0 for left, 2 for right
        this.selection = [];
        this.cageselection = [];
        this.last = -1;
        this.lastx = -1;
        this.lasty = -1;
        this.first = -1;
        this.start_point = {}; //for move_redo
        this.drawing = false;
        this.drawing_mode = -1;
        this.cursol = 0;
        this.cursolS = 0;
        this.old_selection = null;
        this.rect_select_base = null;
        this.rect_surface_draw = false;
        this.select_remove = false;
        this.surface_remove = false;
        this.panelflag = false;
        this.corner_table = []; // Table for quick lookup for cage drawing. First coordinate is cell, second is vertex
        this.types = [[0], [1], [2, 3, 4], [6], [5]]; // In order: cells, vertices, edges, corners, compass
        this.custom_colors = {};
        // Drawing mode
        this.mmode = ""; // Problem mode
        this.mode = {
            "qa": "pu_q",
            "grid": ["1", "2", "1"], //grid,lattice,out
            "pu_q": {
                "edit_mode": "surface",
                "surface": ["", 1],
                "multicolor": ["", 1],
                "line": ["1", 2],
                "lineE": ["1", 2],
                "wall": ["", 2],
                "cage": ["1", 10],
                "number": ["1", 1],
                "symbol": ["circle_L", 1],
                "special": ["thermo", ""],
                "board": ["", ""],
                "move": ["1", ""],
                "combi": ["battleship", 3],
                "sudoku": ["1", 1]
            },
            "pu_a": {
                "edit_mode": "surface",
                "surface": ["", 1],
                "multicolor": ["", 1],
                "line": ["1", 3],
                "lineE": ["1", 3],
                "wall": ["", 3],
                "cage": ["1", 10],
                "number": ["1", 2],
                "symbol": ["circle_L", 1],
                "special": ["thermo", ""],
                "board": ["", ""],
                "move": ["1", ""],
                "combi": ["battleship", 3],
                "sudoku": ["1", 9]
            }
        };
        this.theta = 0;
        this.reflect = [1, 1];
        this.centerlist = [];
        this.solution = "";
        this.sol_flag = 0;
        this.undoredo_counter = 0;
        this.loop_counter = false;
        this.rules = "";
        // caneff: the Share fields' text (#915); a new puzzle keeps the last one's, since a new board is the same page
        this.share_info = { title: "", author: "", source: "", rules: "", message: "", solver: "", ...globalThis.pu?.share_info };
        // caneff: the ticked boxes of the answer check (#916), which a new board keeps as it does the Share fields
        this.answer_check = new Set(globalThis.pu?.answer_check);
        // caneff: the Tab set the links carry, by Penpa+'s English mode names (#920), which a new board keeps too
        this.tab_set = globalThis.pu?.tab_set ?? [];
        this.gridmax = {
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
        }; // also defined in general.js
        this.version = [3, 2, 4]; // Also defined in HTML Script Loading in header tag to avoid Browser Cache Problems
        this.undoredo_disable = false;
        this.comp = false;
        this.multisolution = false;
        this.borderwarning = true;
        this.user_tags = [];
        this.conflicts = new Conflicts(this);
        this.previous_sol = [];
        this.conflict_cells = [];
        this.conflict_cell_values = [];
        this.url = [];
        this.whole_draws_only = false; // caneff: set while every redraw must draw the whole board (#987)
        this.ignored_line_types = {
            2: 1, // Black color
            5: 1, // Grey Color
            80: 1, // Thin
            12: 1, // Dotted
            13: 1 // Fat dots
        };
        this.replaycutoff = 60 * 60 * 1000; // 60 minutes
        this.surface_2_edge_types = ['pentominous', 'araf', 'spiralgalaxies', 'fillomino', 'compass'];
        this.isReplay = false;
        this.linedrawing = false; // Used for lineox composite mode
    }

    reset_puzzle(p) {
        this[p] = {};
        this[p].command_redo = new Stack();
        this[p].command_undo = new Stack();
        this[p].command_replay = new Stack();
        this[p].surface = {};
        this[p].number = {};
        this[p].numberS = {};
        this[p].symbol = {};
        this[p].thermo = [];
        this[p].arrows = [];
        this[p].direction = [];
        this[p].squareframe = [];
        this[p].polygon = [];
        this[p].line = {};
        this[p].lineE = {};
        this[p].wall = {};
        this[p].cage = {};
        this[p].deletelineE = {};
        this[p].killercages = [];
        this[p].nobulbthermo = [];
    }

    reset() {
        // Object and Array initialization for problem/solution mode plus their custom colors
        this.reset_puzzle("pu_q");
        this.reset_puzzle("pu_q_col");
        this.reset_puzzle("pu_a");
        this.reset_puzzle("pu_a_col");

        this.frame = {};
        this.freelinecircle_g = [-1, -1];
        this.point = [];
    }

    reset_board() {
        this.reset_puzzle(this.mode.qa);
        this.reset_puzzle(this.mode.qa + "_col");
    }

    reset_arr() {
        switch (this.mode[this.mode.qa].edit_mode) {
            case "surface":
            case "multicolor":
                this[this.mode.qa].surface = {};
                this[this.mode.qa + "_col"].surface = {};
                break;
            case "line":
                if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] != "4") {
                    this[this.mode.qa].line = {};
                    this[this.mode.qa + "_col"].line = {};
                } else {
                    for (var i in this[this.mode.qa].line) {
                        if (this[this.mode.qa].line[i] === 98) {
                            delete this[this.mode.qa].line[i];
                        }
                    }
                    for (var i in this[this.mode.qa + "_col"].line) {
                        if (this[this.mode.qa + "_col"].line[i] === 98) {
                            delete this[this.mode.qa + "_col"].line[i];
                        }
                    }
                }
                break;
            case "lineE":
                if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === "4") {
                    for (var i in this[this.mode.qa].lineE) {
                        if (this[this.mode.qa].lineE[i] === 98) {
                            delete this[this.mode.qa].lineE[i];
                        }
                    }
                    for (var i in this[this.mode.qa + "_col"].lineE) {
                        if (this[this.mode.qa + "_col"].lineE[i] === 98) {
                            delete this[this.mode.qa + "_col"].lineE[i];
                        }
                    }
                } else if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === "5") {
                    this[this.mode.qa].deletelineE = {};
                    this[this.mode.qa + "_col"].deletelineE = {};
                } else {
                    this[this.mode.qa].lineE = {};
                    this[this.mode.qa + "_col"].lineE = {};
                }
                break;
            case "wall":
                this[this.mode.qa].wall = {};
                this[this.mode.qa + "_col"].wall = {};
                break;
            case "number":
                if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] != "3") {
                    this[this.mode.qa].number = {};
                    this[this.mode.qa + "_col"].number = {};
                } else {
                    this[this.mode.qa].numberS = {};
                    this[this.mode.qa + "_col"].numberS = {};
                }
                break;
            case "symbol":
                this[this.mode.qa].symbol = {};
                this[this.mode.qa + "_col"].symbol = {};
                break;
            case "cage":
                this[this.mode.qa].cage = {};
                this[this.mode.qa + "_col"].cage = {};
                break;
            case "special":
                this[this.mode.qa][this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0]] = [];
                break;
        }
        this.redraw();
    }

    reset_frame_newgrid() {
        this.center_n = this.center_n0;
        this.canvasxy_update();
        this.create_point();
        // this.search_center();
        this.canvas_size_setting();
        this.point_move((this.canvasx * 0.5 - this.point[this.center_n].x + 0.5), (this.canvasy * 0.5 - this.point[this.center_n].y + 0.5), this.theta);
        if (this.reflect[0] === -1) {
            this.point_reflect_LR();
        }
        if (this.reflect[1] === -1) {
            this.point_reflect_UD();
        }
        this.make_frameline();
    }

    // Make various backwards compatibility patches to puzzle data after loading a puzzle in case
    // it uses outdated formats etc.
    load_compat_fixes() {
        for (let mode of ['pu_q', 'pu_a']) {
            // Add multicolor data
            if (this.mode[mode].multicolor === undefined)
                this.mode[mode].multicolor = ["", 1];
        }

        for (let mode of ['pu_q', 'pu_q_col', 'pu_a', 'pu_a_col']) {
            // Put freeline with the regular array since they are now using the same one
            if (this[mode].freeline !== undefined) {
                if (this[mode].freeline.constructor.length !== 0) {
                    for (var line in this[mode].freeline) {
                        let split = this.split_line("line", line);
                        for (var subline of split) {
                            if (this[mode]["line"][subline] === undefined) {
                                this[mode]["line"][subline] = this[mode].freeline[line];
                            }
                        }
                    }
                    this[mode].freeline = {};
                }
            }

            if (this[mode].freelineE !== undefined) {
                if (this[mode].freelineE.constructor.length !== 0) {
                    for (var line in this[mode].freelineE) {
                        let split = this.split_line("lineE", line);
                        for (var subline of split) {
                            if (this[mode]["lineE"][subline] === undefined) {
                                this[mode]["lineE"][subline] = this[mode].freelineE[line];
                            }
                        }
                    }
                    this[mode].freelineE = {};
                }
            }
        }

        this.redraw(); // We updated the line and lineE arrays, so we need to display them again. Otherwise it starts blank
    }

    make_frameline() {
        var gr = 1; // Solid line
        var ot = 2; // Thick line
        if (this.mode.grid[0] === "2") {
            gr = 11; // Dotted line
        } else if (this.mode.grid[0] === "3") {
            gr = 0; // No line
        }
        if (this.mode.grid[2] === "2") { // No Frame
            ot = gr; // The line frame is the same line as the inside
        }
        var max, min, key, corner;
        this.frame = {};
        for (var j = 0; j < this.centerlist.length; j++) {
            corner = this.point[this.centerlist[j]].surround.length;
            for (var i = 0; i < corner; i++) {
                max = Math.max(this.point[this.centerlist[j]].surround[i], this.point[this.centerlist[j]].surround[(i + 1) % corner]);
                min = Math.min(this.point[this.centerlist[j]].surround[i], this.point[this.centerlist[j]].surround[(i + 1) % corner]);
                key = min.toString() + "," + max.toString();
                if (this.frame[key]) {
                    this.frame[key] = gr;
                } else {
                    this.frame[key] = ot;
                }
            }
        }
        this.cellsoutsideFrame = [];
        if (this.grid_is_square()) {
            for (var i = 1; i < this.nx0 - 1; i++) {
                // Cell Center
                let cell_firstrow = i + 1 * this.nx0;
                let cell_lastrow = i + (this.ny0 - 2) * this.nx0;
                this.cellsoutsideFrame.push(cell_firstrow);
                this.cellsoutsideFrame.push(cell_lastrow);

                // Left and Right Edges of first row cell
                let lr_firstrow = this.point[cell_firstrow].neighbor.sort(function(a, b) {
                    return b - a; // Descending
                }).slice(0, 2);
                this.cellsoutsideFrame.push(lr_firstrow[0], lr_firstrow[1]);

                // Left and Right Edges of last row cell
                let lr_lastrow = this.point[cell_lastrow].neighbor.sort(function(a, b) {
                    return b - a; // Descending
                }).slice(0, 2);
                this.cellsoutsideFrame.push(lr_lastrow[0], lr_lastrow[1]);
            }
            for (var j = 1; j < this.ny0 - 1; j++) {
                // Cell Center
                let cell_firstcol = 1 + j * this.nx0;
                let cell_lastcol = this.nx0 - 2 + j * this.nx0;
                this.cellsoutsideFrame.push(cell_firstcol);
                this.cellsoutsideFrame.push(cell_lastcol);

                // Top and bottom Edges of first column cell
                let lr_firstcol = this.point[cell_firstcol].neighbor.sort(function(a, b) {
                    return a - b; // Ascending
                }).slice(0, 2);
                this.cellsoutsideFrame.push(lr_firstcol[0], lr_firstcol[1]);

                // Top and bottom Edges of last column cell
                let lr_lastcol = this.point[cell_lastcol].neighbor.sort(function(a, b) {
                    return a - b; // Ascending
                }).slice(0, 2);
                this.cellsoutsideFrame.push(lr_lastcol[0], lr_lastcol[1]);
            }
        }

        // Remove duplicates
        this.cellsoutsideFrame = [...new Set(this.cellsoutsideFrame.sort(function(a, b) {
            return a - b; // Ascending
        }))]
    }

    // Fill the neighbor array for edges and vertices

    fill_neighbors(point) {
        for (var i in point) {
            if (this.types[0].indexOf(point[i].type) !== -1) {
                for (let j = 0; j < point[i].neighbor.length; j++) {
                    point[point[i].neighbor[j]].neighbor.push(parseInt(i));
                }
                for (let j = 0; j < point[i].surround.length; j++) {
                    point[point[i].surround[j]].neighbor.push(parseInt(i));
                }
            }
        }
        for (var i in point) {
            if (this.types[1].indexOf(point[i].type) !== -1 || this.types[2].indexOf(point[i].type) !== -1) {
                point[i].neighbor = [...new Set(point[i].neighbor)];
            }
        }
        return point;
    }

    // For this function to work correctly, cells need to have their surrond to be exact and their neighbor to contain all correct edges (there may be more edges than the correct ones)
    // This function fills in the rest of the fields, and modify incorrect fields if needed

    fix_points(point) {
        // First pass - reset fields
        for (var i in point) {
            if (this.types[0].indexOf(point[i].type) !== -1) {
                point[i].adjacent = [];
            }
            if (this.types[1].indexOf(point[i].type) !== -1) {
                point[i].adjacent = [];
                point[i].neighbor = [];
                point[i].edge_to_vertex = [];
            }
            if (this.types[2].indexOf(point[i].type) !== -1) {
                point[i].adjacent = [];
                point[i].neighbor = [];
                point[i].edge_to_vertex = [];
            }
        }

        // Second pass - correctly link edges with their incident vertices, and vice versa
        for (var i in point) {
            // For all cells
            if (this.types[0].indexOf(point[i].type) !== -1 && point[i].use !== -1) {
                let deltas = [];
                let vertices = point[i].surround;
                let edge_bank = point[i].neighbor;
                vertices = [...new Set(vertices)]
                edge_bank = [...new Set(edge_bank)];
                // Find all possible pairs of vertices
                for (let j = 0; j < vertices.length; j++) {
                    point[vertices[j]].neighbor.push(parseInt(i));
                    for (let k = j + 1; k < vertices.length; k++) {
                        let not_connected = false;
                        let vertex1 = point[vertices[j]];
                        let vertex2 = point[vertices[k]];
                        for (let l = 0; l < vertices.length; l++) {
                            if (l !== j && l !== k) {
                                if ((this.distance_to_line(vertex1, vertex2, point[vertices[l]]) < 0.001) && this.between_points(vertex1, vertex2, point[vertices[l]])) {
                                    not_connected = true;
                                }
                            }
                        }
                        if (!not_connected) {
                            for (let l = 0; l < edge_bank.length; l++) {
                                let delta = this.distance_to_line(vertex1, vertex2, point[edge_bank[l]]);
                                if (this.between_points(vertex1, vertex2, point[edge_bank[l]])) {
                                    deltas.push({
                                        diff: delta,
                                        v1: Math.min(vertices[j], vertices[k]),
                                        v2: Math.max(vertices[j], vertices[k]),
                                        edge: edge_bank[l]
                                    });
                                }
                            }
                        }
                    }
                }
                // Sort the distance, and find the best matches
                // caneff: an edge on its vertices' line is off it only by rounding, which differs with the cell size; counted as 0,
                // the stable sort keeps the order the edges were found in, so a cell's edges, and so a cage's history keys, are in
                // the same order at every cell size (#137)
                const onLine = (delta) => (delta.diff < 0.001 ? 0 : delta.diff);
                deltas.sort((a, b) => onLine(a) - onLine(b));
                let edges = [];
                for (let j = 0; j < vertices.length; j++) {
                    // Fill in the edge_to_vertex data, and add the cell to the edge's neighbour
                    point[deltas[j].edge].edge_to_vertex = [deltas[j].v1, deltas[j].v2];
                    point[deltas[j].edge].neighbor.push(parseInt(i));
                    edges.push(deltas[j].edge);
                }
                point[i].neighbor = edges;
            }
        }
        // Third pass - fix cells and vertices' adjacent fields
        for (var i in point) {
            // For all edges, which now have correct edge_to_vertex and neighbor data
            if (this.types[2].indexOf(point[i].type) !== -1) {
                let edge = point[i];
                for (let j = 0; j < 2; j++) {
                    // Fix vertices adjacent
                    if (!!edge.edge_to_vertex) {
                        if (edge.edge_to_vertex.length == 2) {
                            point[edge.edge_to_vertex[j]].adjacent.push(parseInt(edge.edge_to_vertex[(j + 1) % 2]));
                        }
                    }
                    // Fix cells adjacent
                    if (edge.neighbor.length == 2) {
                        point[edge.neighbor[j]].adjacent.push(parseInt(edge.neighbor[(j + 1) % 2]));
                    }
                }
                // Fix vertices' edge_to_vertex
                if (!!edge.edge_to_vertex) {
                    for (let j = 0; j < edge.edge_to_vertex.length; j++)
                        point[edge.edge_to_vertex[j]].edge_to_vertex.push(parseInt(i));
                }
            }
        }
        return point;
    }

    // Create connections for all corners
    point_connect_corners(point) {
        for (var i in point) {
            if (this.types[2].indexOf(point[i].type) !== -1) {
                let edge = point[i];
                let cells = edge.neighbor;
                let vertices = edge.edge_to_vertex;
                if (vertices.length == 2) {
                    for (let j = 0; j < cells.length; j++) {
                        if (!!point[this.corner_table[cells[j]][vertices[0]]] && !!point[this.corner_table[cells[j]][vertices[1]]]) {
                            point[this.corner_table[cells[j]][vertices[0]]].adjacent.push(parseInt(this.corner_table[cells[j]][vertices[1]]));
                            point[this.corner_table[cells[j]][vertices[1]]].adjacent.push(parseInt(this.corner_table[cells[j]][vertices[0]]));
                        }
                    }
                }
                if (cells.length == 2) {
                    for (let j = 0; j < 2; j++) {
                        if (!!point[this.corner_table[cells[0]][vertices[j]]] && !!point[this.corner_table[cells[1]][vertices[j]]]) {
                            point[this.corner_table[cells[1]][vertices[j]]].adjacent.push(parseInt(this.corner_table[cells[0]][vertices[j]]));
                            point[this.corner_table[cells[0]][vertices[j]]].adjacent.push(parseInt(this.corner_table[cells[1]][vertices[j]]));
                        }
                    }
                }
            }
        }
        return point;
    }

    // Add neighbor and surround to each of the corners
    point_fillin_corners(point) {
        let cells = [];
        let corners = [];
        for (var i in point) {
            if (this.types[0].indexOf(point[i].type) !== -1) {
                cells.push(parseInt(i));
            }
            if (this.types[3].indexOf(point[i].type) !== -1 && point[i].use === 1) {
                corners.push(parseInt(i));
                point[i].adjacent = [];
                point[i].neighbor = [];
                point[i].surround = [];
            }
        }
        for (let i = 0; i < cells.length; i++) {
            this.corner_table[cells[i]] = [];
            let cell = point[cells[i]];
            for (let j = 0; j < cell.surround.length; j++) {
                let vertex = point[cell.surround[j]];
                let min = 1;
                let corner = 0;
                for (let k = 0; k < corners.length; k++) {
                    let corner_point = point[corners[k]];
                    let diff = this.distance_to_line(cell, vertex, corner_point);
                    if ((min > diff) && (Math.min(vertex.use, cell.use) !== -1) && this.between_points(vertex, cell, corner_point)) {
                        min = diff;
                        corner = corners[k];
                    }
                }
                if (corner !== 0) {
                    point[corner].surround.push(parseInt(cell.surround[j]));
                    point[corner].neighbor.push(parseInt(cells[i]));
                    this.corner_table[cells[i]][cell.surround[j]] = corner;
                }
            }
        }
        return point;
    }

    // Helper functions
    distance_to_line(line1, line2, point) {
        if (!line1 || !line2 || !point) {
            return Number.MAX_VALUE;
        }
        return Math.abs((line1.y - line2.y) * point.x - (line1.x - line2.x) * point.y + (line1.x * line2.y) - (line1.y * line2.x)) /
            Math.sqrt((line1.y - line2.y) ** 2 + (line1.x - line2.x) ** 2);
    }

    between_points(p1, p2, test) {
        if (!p1 || !p2 || !test) {
            return false;
        }
        return (Math.min(p1.x, p2.x) <= (test.x + 0.00001)) && ((test.x - 0.00001) <= Math.max(p1.x, p2.x)) &&
            (Math.min(p1.y, p2.y) <= (test.y + 0.00001)) && ((test.y - 0.00001) <= Math.max(p1.y, p2.y));
    }


    // Create corners to be used by the puzzle
    create_corners(point, radius, k) {
        for (var i in point) {
            if (this.types[0].indexOf(point[i].type) !== -1 && point[i].use !== -1) {
                this.corner_table[i] = [];
                let cell = point[i];
                for (let j = 0; j < cell.surround.length; j++) {
                    point[k] = new Point(cell.x * radius + point[cell.surround[j]].x * (1 - radius), cell.y * radius + point[cell.surround[j]].y * (1 - radius), 6, [], [parseInt(cell.surround[j])], 1, [parseInt(i)]);
                    this.corner_table[i][cell.surround[j]] = parseInt(k);
                    k = k + 1;
                }
            }
        }
        return [point, k];
    }

    point_move(x, y, theta) {
        var x0 = this.canvasx * 0.5 + 0.5; // Rotate the canvas center +0.5, enter x,y +0.5 when moving in parallel
        var y0 = this.canvasy * 0.5 + 0.5;
        var x1, y1, x2, y2;
        theta = theta / 180 * Math.PI;
        for (var i in this.point) {
            x1 = this.point[i].x + x;
            y1 = this.point[i].y + y;
            x2 = (x1 - x0) * Math.cos(theta) - (y1 - y0) * Math.sin(theta) + x0;
            y2 = (x1 - x0) * Math.sin(theta) + (y1 - y0) * Math.cos(theta) + y0;
            this.point[i].x = x2;
            this.point[i].y = y2;
        }
        this.point_usecheck();
    }

    search_center() {
        var xmax = 0,
            xmin = 1e5;
        var ymax = 0,
            ymin = 1e5;
        for (var i of this.centerlist) {
            if (this.point[i].x > xmax) {
                xmax = this.point[i].x;
            }
            if (this.point[i].x < xmin) {
                xmin = this.point[i].x;
            }
            if (this.point[i].y > ymax) {
                ymax = this.point[i].y;
            }
            if (this.point[i].y < ymin) {
                ymin = this.point[i].y;
            }
        }
        var x = (xmax + xmin) / 2;
        var y = (ymax + ymin) / 2;
        this.width = (xmax - xmin) / this.size + 2;
        this.height = (ymax - ymin) / this.size + 2;

        var min0, min = 10e6;
        var num = 0;
        for (var i in this.point) {
            min0 = (x - this.point[i].x) ** 2 + (y - this.point[i].y) ** 2;
            if (min0 < min) {
                min = min0;
                num = i;
            }
        }
        this.center_n = parseInt(num);
    }

    search_center_pixel() {
        var obj = this.gridspace_calculate();
        var yu = obj.yu,
            yd = obj.yd,
            xl = obj.xl,
            xr = obj.xr;
        var x = (xl + xr) / 2;
        var y = (yu + yd) / 2;
        this.width = (xr - xl) / this.size + 1;
        this.height = (yd - yu) / this.size + 1;

        var min0, min = 10e6;
        var num = 0;
        for (var i in this.point) {
            min0 = (x - this.point[i].x) ** 2 + (y - this.point[i].y) ** 2;
            if (min0 < min) {
                min = min0;
                num = i;
            }
        }
        this.center_n = parseInt(num);

        var out = 1;
        if (yu <= 0 || yd >= this.canvasy || xl <= 0 || xr >= this.canvasx) {
            out = 0;
        }
        return out;
    }

    rotate_UD() {
        this.point_reflect_UD();
        this.reflect[1] *= -1;
        this.redraw();
    }

    rotate_LR() {
        this.point_reflect_LR();
        this.reflect[0] *= -1;
        this.redraw();
    }

    point_reflect_LR() {
        var x0 = this.canvasx * 0.5 + 0.5;
        for (var i in this.point) {
            this.point[i].x = 2 * x0 - this.point[i].x;
        }
        this.point_usecheck();
    }

    point_reflect_UD() {
        var y0 = this.canvasy * 0.5 + 0.5;
        for (var i in this.point) {
            this.point[i].y = 2 * y0 - this.point[i].y;
        }
        this.point_usecheck();
    }

    rotate_center() {
        var out = this.search_center_pixel(); // Calculate center coordinates from pixel data
        this.point_move((this.canvasx * 0.5 - this.point[this.center_n].x + 0.5), (this.canvasy * 0.5 - this.point[this.center_n].y + 0.5), 0);
        this.point_usecheck();
        this.redraw();
    }

    rotate_size() {
        var out = 0;
        var i = 0;
        while (out === 0 && i < 10) { // If the image sticks out, try again 5 times
            out = this.search_center_pixel();
            this.width_c = this.width;
            this.height_c = this.height;
            this.canvasxy_update();
            this.canvas_size_setting();
            this.point_move((this.canvasx * 0.5 - this.point[this.center_n].x + 0.5), (this.canvasy * 0.5 - this.point[this.center_n].y + 0.5), 0);
            this.point_usecheck();
            this.redraw();
            i++;
        }

    }

    rotate_grid(th, canvasupdate = true) {
        this.theta = (this.theta + th * this.reflect[0] * this.reflect[1] + 360) % 360;
        if (canvasupdate) {
            this.canvasxy_update();
            this.canvas_size_setting();
        }
        this.point_move(0, 0, th);
        this.redraw();
    }

    rotate_theta(th, sign = 1) {
        th = (th + (sign * this.theta));
        if (this.reflect[0] === -1) {
            th = (180 - th + 360) % 360;
        }
        if (this.reflect[1] === -1) {
            th = (360 - th + 360) % 360;
        }
        th = th / 180 * Math.PI;
        return th;
    }

    resize_top(sign, celltype = 'black') {
        sign = parseInt(sign);
        if ((this.ny + 1 * sign) <= this.gridmax['square'] && (this.ny + 1 * sign) > 0) {
            this.resize_board('t', sign, celltype);
            this.redraw();
        } else {
            if (sign === 1) {
                errorMsg('Max row size reached <h2 class="warn">' + this.gridmax['square'] + '</h2>');
            } else {
                errorMsg('Min row size reached <h2 class="warn">1</h2>');
            }
        }
    }

    resize_bottom(sign, celltype = 'black') {
        sign = parseInt(sign);
        if ((this.ny + 1 * sign) <= this.gridmax['square'] && (this.ny + 1 * sign) > 0) {
            this.resize_board('b', sign, celltype);
            this.redraw();
        } else {
            if (sign === 1) {
                errorMsg('Max row size reached <h2 class="warn">' + this.gridmax['square'] + '</h2>');
            } else {
                errorMsg('Min row size reached <h2 class="warn">1</h2>');
            }
        }
    }

    resize_left(sign, celltype = 'black') {
        sign = parseInt(sign);
        if ((this.nx + 1 * sign) <= this.gridmax['square'] && (this.nx + 1 * sign) > 0) {
            this.resize_board('l', sign, celltype);
            this.redraw();
        } else {
            if (sign === 1) {
                errorMsg('Max column size reached <h2 class="warn">' + this.gridmax['square'] + '</h2>');
            } else {
                errorMsg('Min column size reached <h2 class="warn">1</h2>');
            }
        }
    }

    resize_right(sign, celltype = 'black') {
        sign = parseInt(sign);
        if ((this.nx + 1 * sign) <= this.gridmax['square'] && (this.nx + 1 * sign) > 0) {
            this.resize_board('r', sign, celltype);
            this.redraw();
        } else {
            if (sign === 1) {
                errorMsg('Max column size reached <h2 class="warn">' + this.gridmax['square'] + '</h2>');
            } else {
                errorMsg('Min column size reached <h2 class="warn">1</h2>');
            }
        }
    }

    make_resize_point_translator(side, sign, originalnx0, originalny0) {
        const stride = originalnx0 * originalny0;
        if (side === 't') {
            // Shift point to the next row
            return (k) => {
                if (k >= 0) {
                    k = parseInt(k);
                    let band = Math.floor(k / stride);
                    let offset = [1, 2, 3, 4, 8, 8, 8, 8, 12, 12, 12, 12][band] * originalnx0 || 0;
                    return k + offset * sign;
                } else {
                    return k;
                }
            }
        }
        if (side === 'b') {
            // Maintain point in the same row
            return (k) => {
                if (k >= 0) {
                    k = parseInt(k);
                    let band = Math.floor(k / stride);
                    let offset = [0, 1, 2, 3, 4, 4, 4, 4, 8, 8, 8, 8][band] * originalnx0 || 0;
                    return k + offset * sign;
                } else {
                    return k;
                }
            }
        }
        if (side === 'l') {
            // Shift point to next column
            return (k) => {
                if (k >= 0) {
                    k = parseInt(k);
                    let factor = Math.floor(k / stride);
                    let typeOffset = [0, 1, 2, 3, 4, 4, 4, 4, 8, 8, 8, 8][factor] || 0;
                    let pointsPerType = [1, 1, 1, 1, 4, 4, 4, 4, 4, 4, 4, 4][factor] || 1;
                    let normal_cursor = parseInt((k - typeOffset * stride) / pointsPerType);
                    let offset = (parseInt(normal_cursor / originalnx0) + 1) * pointsPerType + typeOffset * originalny0;
                    return k + offset * sign;
                } else {
                    return k;
                }
            }
        }
        if (side === 'r') {
            // Maintain point in the same column
            return (k) => {
                if (k >= 0) {
                    k = parseInt(k);
                    let factor = Math.floor(k / stride);
                    let typeOffset = [0, 1, 2, 3, 4, 4, 4, 4, 8, 8, 8, 8][factor] || 0;
                    let pointsPerType = [1, 1, 1, 1, 4, 4, 4, 4, 4, 4, 4, 4][factor] || 1;
                    let normal_cursor = parseInt((k - typeOffset * stride) / pointsPerType);
                    let offset = (parseInt(normal_cursor / originalnx0)) * pointsPerType + typeOffset * originalny0;
                    return k + offset * sign;
                } else {
                    return k;
                }
            }
        }
    }

    resize_board(side, sign, celltype = 'black') {
        let originalspace = [...this.space];
        if (celltype === 'white') {
            let spaceSide = ['t', 'b', 'l', 'r'].indexOf(side);
            // Over, under, left, right
            if (sign === 1) {
                this.space[spaceSide] = this.space[spaceSide] + 1;
            } else {
                if (this.space[spaceSide] > 0) {
                    this.space[spaceSide] = this.space[spaceSide] - 1;
                } else {
                    return; // Protect board content
                }
            }
        }
        let originalnx0 = parseInt(this.nx0);
        let originalny0 = parseInt(this.ny0);

        if (side === 't' || side === 'b') {
            this.ny = this.ny + (1 * sign); // Rows, Adding/Removing 1 row
            this.ny0 = this.ny + 4;
            if ((this.get_orientation('t') % 2) === 0) {
                this.height0 = this.ny + 1;
                this.height_c = this.height0;
                this.height = this.height_c;
                this.canvasy = this.height_c * this.size;
            } else {
                this.width0 = this.ny + 1;
                this.width_c = this.width0;
                this.width = this.width_c;
                this.canvasx = this.width_c * this.size;
            }
        } else {
            this.nx = this.nx + (1 * sign); // Columns, Adding/Removing 1 column
            this.nx0 = this.nx + 4;
            if ((this.get_orientation('r') % 2) === 0) {
                this.width0 = this.nx + 1;
                this.width_c = this.width0;
                this.width = this.width_c;
                this.canvasx = this.width_c * this.size;
            } else {
                this.height0 = this.nx + 1;
                this.height_c = this.height0;
                this.height = this.height_c;
                this.canvasy = this.height_c * this.size;
            }
        }

        // Find the missing and added boxes
        let old_centerlist = this.centerlist;
        let old_idealcenterlist = []; // If no box was missing
        for (let j = 2 + originalspace[0]; j < originalny0 - 2 - originalspace[1]; j++) {
            for (let i = 2 + originalspace[2]; i < originalnx0 - 2 - originalspace[3]; i++) { // the top and left edges are unused
                old_idealcenterlist.push(i + j * originalnx0);
            }
        }
        let boxremove = old_idealcenterlist.filter(x => old_centerlist.indexOf(x) === -1);
        let boxadd = old_centerlist.filter(x => old_idealcenterlist.indexOf(x) === -1);

        this.create_point();
        this.centerlist = [];
        // Create full centerlist to allow correct board centering
        for (var j = 2; j < this.ny0 - 2; j++) {
            for (var i = 2; i < this.nx0 - 2; i++) {
                this.centerlist.push(i + j * (this.nx0));
            }
        }

        this.search_center();
        this.center_n0 = this.center_n;
        this.canvasxy_update();
        this.canvas_size_setting();
        this.point_move((this.canvasx * 0.5 - this.point[this.center_n].x + 0.5), (this.canvasy * 0.5 - this.point[this.center_n].y + 0.5), this.theta);
        if (this.reflect[0] === -1) {
            this.point_reflect_LR();
        }
        if (this.reflect[1] === -1) {
            this.point_reflect_UD();
        }

        // Translate function
        const translate_fn = this.make_resize_point_translator(side, sign, originalnx0, originalny0);

        // Reset centerlist to match the margins
        this.centerlist = []
        for (let j = 2 + this.space[0]; j < this.ny0 - 2 - this.space[1]; j++) {
            for (let i = 2 + this.space[2]; i < this.nx0 - 2 - this.space[3]; i++) { // the top and left edges are unused
                this.centerlist.push(i + j * (this.nx0));
            }
        }

        // Remove Box elements
        for (let n = 0; n < boxremove.length; n++) {
            let num = boxremove[n];
            let m = translate_fn(num);
            let index = this.centerlist.indexOf(m);
            if (index !== -1) {
                this.centerlist.splice(index, 1);
            }
        }

        // Add Box elements
        for (let n = 0; n < boxadd.length; n++) {
            let num = boxadd[n];
            let m = translate_fn(num);
            let index = this.centerlist.indexOf(m);
            if (index === -1) {
                this.centerlist.push(m);
            }
        }

        this.make_frameline();
        this.translate_puzzle_elements(translate_fn);
    }

    // Universal function to translate all elements in a puzzle:
    // - cursor
    // - selection
    // - conflicts
    // - all pu_q and pu_a puzzle elements
    // - embedded solution (single and multiple)
    //
    // Currently used for resizing the board.
    // Or in the future to insert or delete a row/col, given the proper translate function.
    translate_puzzle_elements(translate_fn) {
        this.cursol = translate_fn(this.cursol);
        this.cursolS = translate_fn(this.cursolS);
        this.freelinecircle_g[0] = translate_fn(this.freelinecircle_g[0]);
        this.freelinecircle_g[1] = translate_fn(this.freelinecircle_g[1]);
        this.selection = this.selection.map(translate_fn);
        this.conflict_cells = this.conflict_cells.map(translate_fn);

        let pu_qa = ["pu_q", "pu_a", "pu_q_col", "pu_a_col"];

        for (let i of pu_qa) {
            // Translate redo/undo/replay buffer
            for (let commandstack of ['command_redo', 'command_undo', 'command_replay']) {
                // caneff: copies, since a save tells a changed entry by identity (#978)
                this[i][commandstack].__a = this[i][commandstack].__a.map(a => a && [...a]);
                for (let a of this[i][commandstack].__a) {
                    if (a && a.length >= 4) {
                        // ['line', '25,39', ... ]
                        if (typeof a[1] === 'string') {
                            a[1] = a[1].split(',').map(translate_fn).join(',');
                        }
                        // ['arrows', -1, [216, ... ], ...]
                        else if (a[1] === -1) {
                            if (a[2]) {
                                for (let a2 in a[2]) {
                                    a[2][a2] = translate_fn(a[2][a2]);
                                }
                            }
                        } else {
                            a[1] = translate_fn(a[1]);
                        }
                    }
                }
            }

            // Translate point features
            for (let feature of ['surface', 'number', 'numberS', 'symbol']) {
                if (this[i][feature]) {
                    let temp = this[i][feature];
                    this[i][feature] = {};
                    let keys = Object.keys(temp);
                    for (let k = 0; k < keys.length; k++) {
                        let m = translate_fn(keys[k]);
                        this[i][feature][m] = temp[keys[k]];
                    }
                }
            }

            // Translate point-pair features
            for (let feature of ['line', 'lineE', 'deletelineE', 'wall', 'cage']) {
                if (this[i][feature]) {
                    let temp = this[i][feature];
                    this[i][feature] = {};
                    for (let k in temp) {
                        if (k.includes(',')) {
                            let k1 = translate_fn(k.split(",")[0]);
                            let k2 = translate_fn(k.split(",")[1]);
                            let key = (k1.toString() + "," + k2.toString());
                            this[i][feature][key] = temp[k];
                        } else { // Exception for 'x' mark
                            let m = translate_fn(k);
                            this[i][feature][m] = temp[k];
                        }
                    }
                }
            }

            // Translate point array features
            for (let feature of ['thermo', 'nobulbthermo', 'arrows', 'direction', 'squareframe', 'killercages', 'polygon']) {
                if (this[i][feature]) {
                    let temp = this[i][feature];
                    this[i][feature] = new Array(temp.length);
                    for (let k in temp) {
                        if (Array.isArray(temp[k])) {
                            for (let m = 0; m <= (temp[k].length - 1); m++) {
                                temp[k][m] = translate_fn(temp[k][m]);
                            }
                        }
                        this[i][feature][k] = temp[k];
                    }
                }
            }
        }

        // Translate solution
        if (this.solution) {
            // caneff: a solution entry is a cell index, an exact surface array [cell, color...], or a "cell,value" key such as "75,1E"
            const translate_solution_cell = (entry) => {
                if (Array.isArray(entry)) {
                    return [translate_fn(entry[0]), ...entry.slice(1)];
                }
                let parts = entry.toString().split(",");
                parts[0] = translate_fn(parts[0]);
                return parts.join(",");
            };
            if (!this.multisolution) {
                let sol = JSON.parse(this.solution);
                for (let sol_count in sol) {
                    if (sol[sol_count]) {
                        switch (parseInt(sol_count)) {
                            case 0: // shading
                                for (let i in sol[sol_count]) {
                                    sol[sol_count][i] = translate_solution_cell(sol[sol_count][i]);
                                }
                                break;
                            case 1: // Line / FreeLine
                            case 2: // Edge / FreeEdge
                            case 3: // Wall
                                for (let i in sol[sol_count]) {
                                    let parts = sol[sol_count][i].split(",");
                                    parts[0] = translate_fn(parts[0]);
                                    parts[1] = translate_fn(parts[1]);
                                    sol[sol_count][i] = parts.join(",");
                                }
                                break;
                            case 4: // Number
                                for (let i in sol[sol_count]) {
                                    let parts = sol[sol_count][i].split(",");
                                    parts[0] = translate_fn(parts[0]);
                                    sol[sol_count][i] = parts.join(",");
                                }
                                break;
                            case 5: // Symbol
                                for (let i in sol[sol_count]) {
                                    sol[sol_count][i] = translate_solution_cell(sol[sol_count][i]);
                                }
                                break;
                        }
                        sol[sol_count].sort();
                    }
                }
                pu.solution = JSON.stringify(sol);
            } else {
                let sol = this.solution;
                let sol_count = -1; // as list indexing starts at 0

                // loop through and check which "OR" settings are selected
                for (const id of this.answer_check_ticked(true)) {
                    // incrementing solution count by 1
                    sol_count++;

                    // Extracting the checkbox id. First 7 chracters "sol_or_" are sliced.
                    let sol_id = id.slice(7);
                    switch (sol_id) {
                        case "surface":
                        case "surface_exact": // caneff: entries are [cell, color...]
                        case "number":
                        case "math": // caneff: "cell,value" like number
                            for (let i in sol[sol_count]) {
                                sol[sol_count][i] = translate_solution_cell(sol[sol_count][i]);
                            }
                            break;
                        case "loopline":
                        case "loopline_exact": // caneff: exact answers hold "a,b,style" like loopline
                        case "loopedge":
                        case "loopedge_exact": // caneff: exact answers hold "a,b,style" like loopedge
                        case "wall":
                            for (let i in sol[sol_count]) {
                                let parts = sol[sol_count][i].split(",");
                                parts[0] = translate_fn(parts[0]);
                                parts[1] = translate_fn(parts[1]);
                                sol[sol_count][i] = parts.join(",");
                            }
                            break;
                        case "square":
                        case "circle":
                        case "tri":
                        case "arrow":
                        case "battleship":
                        case "tent":
                        case "star":
                        case "akari":
                        case "mine":
                            for (let i in sol[sol_count]) {
                                sol[sol_count][i] = translate_fn(sol[sol_count][i]).toString();
                            }
                            break;
                    }
                    sol[sol_count].sort();
                }
            }
        }
    }

    rotate_reset() {
        this.width_c = this.width0;
        this.height_c = this.height0;
        this.center_n = this.center_n0; //reset for maketext
        this.canvasxy_update();
        this.canvas_size_setting();
        this.point_move((this.canvasx * 0.5 - this.point[this.center_n].x + 0.5), (this.canvasy * 0.5 - this.point[this.center_n].y + 0.5), 0);
        this.redraw();
    }

    point_usecheck() {
        for (var i in this.point) {
            if (this.point[i].use !== -1) {
                if (this.point[i].x < this.margin || this.point[i].x > this.canvasx - this.margin || this.point[i].y < this.margin || this.point[i].y > this.canvasy - this.margin) {
                    this.point[i].use = 0;
                } else {
                    this.point[i].use = 1;
                }
            }
        }
    }

    canvasxy_update() { //space for imagesave
        this.size = this.displaysize;
        this.canvasx = (this.width_c) * this.size;
        this.canvasy = (this.height_c) * this.size;
    }

    canvas_size_setting() {
        this.canvas.width = this.canvasx * this.resol;
        this.canvas.height = this.canvasy * this.resol;
        PatchRedraw.forget(this.canvas); // caneff: setting a canvas's size blanks it (#987)
        this.ctx.scale(this.resol, this.resol);
        this.canvas.style.width = this.canvasx.toString() + "px";
        this.canvas.style.height = this.canvasy.toString() + "px";
        this.obj.style.width = this.canvas.style.width;
        this.obj.style.height = this.canvas.style.height;
    }

    gridspace_calculate() {
        this.redraw();
        // ピクセルデータから計算
        var pixels = this.ctx.getImageData(0, 0, this.canvas.width, this.canvas.height);
        var data = pixels.data;
        var textHeight = 0;
        var currentRow = -1

        let iswhite = function(r, g, b) {
            return (r > 250) && (g > 250) && (b > 250);
        }
        for (var i = 0, len = data.length; i < len; i += 4) {
            var r = data[i],
                g = data[i + 1],
                b = data[i + 2],
                alpha = data[i + 3];
            if (!iswhite(r, g, b)) {
                var yu = (Math.floor((i / 4) / this.canvas.width)) / this.resol;
                break;
            }
        }
        ;
        for (var i = data.length - 4; i > 0; i -= 4) {
            var r = data[i],
                g = data[i + 1],
                b = data[i + 2],
                alpha = data[i + 3];
            if (!iswhite(r, g, b)) {
                var yd = (Math.floor((i / 4) / this.canvas.width) + 1) / this.resol;
                break;
            }
        }
        for (var i = 0, len = data.length; i < len; i += 4) {
            var j = ((i / 4) % this.canvas.height) * this.canvas.width * 4 + Math.floor((i / 4) / this.canvas.height) * 4;
            var r = data[j],
                g = data[j + 1],
                b = data[j + 2],
                alpha = data[j + 3];
            if (!iswhite(r, g, b)) {
                var xl = (((j / 4) % this.canvas.width)) / this.resol;
                break;
            }
        }
        ;
        for (var i = data.length - 4; i > 0; i -= 4) {
            var j = ((i / 4) % this.canvas.height) * this.canvas.width * 4 + Math.floor((i / 4) / this.canvas.height) * 4;
            var r = data[j],
                g = data[j + 1],
                b = data[j + 2],
                alpha = data[j + 3];
            if (!iswhite(r, g, b)) {
                var xr = (((j / 4) % this.canvas.width) + 1) / this.resol;
                break;
            }
        }

        var obj = new Object();
        obj.yu = yu;
        obj.yd = yd;
        obj.xl = xl;
        obj.xr = xr;
        return obj;
    }

    grid_is_square() {
        return (this.gridtype == "square" || this.gridtype == "kakuro" || this.gridtype == "sudoku");
    }

    // caneff: Number's 1/4 sub-mode can leave a selection index that is not a point, which draw_selection cannot draw
    drop_stale_selection() {
        this.selection = this.selection.filter(k => this.point[k]);
    }

    mode_set(mode, loadtype = 'new', skipredraw = false) {
        this.drop_stale_selection();
        this.mode[this.mode.qa].edit_mode = mode;
        setControl('mo_' + mode, 'checked', true); // caneff: a button of index.html's (#923)
        this.submode_check(mode, this.mode[this.mode.qa][mode][0], true); // one redraw, at the end (#52)
        if (mode === "symbol" && !this.panelflag) {
            // Show the panel on the first time landing and then respect user's choice
            Puzzle.host.showPanel(true);
            this.panelflag = true;
        } else if ((mode === "number" || mode === "symbol" || mode === "sudoku") &&
            ((this.ondown_key === "touchstart") || (loadtype === "url" && window.ondown_key === "touchstart"))) {
            // Automatically show panel while in number or shape or sudoku mode on the Mobile/Ipad device
            Puzzle.host.showPanel(true);
        } else if (this.ondown_key === "touchstart") {
            // Turn off panel while switching to other modes on Mobile/Ipad
            Puzzle.host.showPanel(false);
        }
        const submode = this.mode[this.mode.qa][mode][0];
        const style = this.mode[this.mode.qa][mode][1];
        this.stylemode_check(mode, style);
        if (mode === "symbol") {
            this.subsymbolmode(submode, true);
        } else if (mode === "combi") {
            this.subcombimode(submode, true);
        } else if (mode === "number") {
            const dir = this.mode[this.mode.qa][mode][2] || 'R';
            this.set_orientation(dir);
        }
        if (this.custom_colors_on && penpa_modes[this.gridtype].customcolor.includes(mode)) {
            // caneff: the colour this tool remembers or starts at, never the last tool's (#866). A loaded link carries the
            // one colour last picked, which its tool takes up again.
            if (loadtype === 'url' && this.mode[this.mode.qa][mode][2])
                this.custom_colors[this.tool_colour_key()] = this.mode[this.mode.qa][mode][2];
            let cc = this.tool_colour() || this.mode[this.mode.qa][mode][2];
            if (cc) {
                Puzzle.host.pickColour(cc); // caneff: #923
            }
            setControlDisplay('style_special', 'inline'); // caneff: #923
        } else {
            setControlDisplay('style_special', 'none'); // caneff: #923
        }

        // If panel is ON, show Mode info on header
        setControl('float-key-header-lb', 'innerHTML', "Mode: " + mode_names[mode]); // caneff: #923

        if (mode === "number") {
            // Update cursolS after mode switch, because it is not set in all modes.
            pu.cursolS = 4 * (pu.cursol + pu.nx0 * pu.ny0);
            let isNumberS = ["3", "9", "11"].includes(pu.mode[pu.mode.qa][pu.mode[pu.mode.qa].edit_mode][0])
            let enableLoadButton = (!isNumberS && pu[pu.mode.qa].number[pu.cursol]) || (isNumberS && pu[pu.mode.qa].numberS[pu.cursolS]);
            setControl("closeBtn_input3", "disabled", !enableLoadButton); // caneff: #923
            setControlDisplay('orientation_button', 'block'); // caneff: #923
        }

        if (!skipredraw)
            this.redraw();
    }

    number_multi_enabled() {
        let edit_mode = this.mode[this.mode.qa].edit_mode;
        let submode = this.mode[this.mode.qa][edit_mode][0];
        return (edit_mode === "number" && !["2", "3", "9"].includes(submode)); // ignore arrow submode
    }

    set_custom_color(name) {
        if (this.custom_colors_on) {
            // set the custom color to default
            let cc = this.custom_colors[name];
            if (cc === undefined)
                cc = CustomColor.default_stylemode_color(name) || CustomColor.default_specialmode_color(name); // caneff: a Special tool starts at its own default (#866)
            if (cc) {
                Puzzle.host.pickColour(cc); // caneff: #923
            }
        }
    }

    // The sub-mode goes to the mode in use; `mode` names whose list `submode` is from, and a choice with no button leaves
    // it as it is. The button is pressed for the code that still reads it.
    submode_check(mode, submode, skipredraw = false) {
        this.drop_stale_selection();
        const name = 'sub_' + mode + submode; // the choice's button, and the key of its custom colour
        // caneff: whether there is such a choice comes from the tool table, as a page with no buttons has it too (#923)
        if (TOOL_TABLE.modes[mode]?.subs?.some(([value]) => value === String(submode))) {
            setControl(name, 'checked', true);
            this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] = String(submode);
            this.cursolcheck(); // override

            if (pu.mode[pu.mode.qa].edit_mode === "number") {
                let isNumberS = ["3", "9", "11"].includes(pu.mode[pu.mode.qa][pu.mode[pu.mode.qa].edit_mode][0])
                let enableLoadButton = (!isNumberS && pu[pu.mode.qa].number[pu.cursol]) || (isNumberS && pu[pu.mode.qa].numberS[pu.cursolS]);
                setControl("closeBtn_input3", "disabled", !enableLoadButton); // caneff: #923
            }
            if (!skipredraw)
                this.redraw(); // Board cursor update
        }
        this.type = this.type_set(); // Coordinate type to select
        this.set_custom_color(name);
    }

    // The sub-mode a held Shift or Ctrl lends, or gives back: the board is redrawn only if the switch moved the cursor or
    // dropped a selection (#989).
    submode_hold(mode, submode) {
        const shown = () => [this.cursol, this.cursolS, this.selection.length].join();
        const before = shown();
        this.submode_check(mode, submode, true);
        if (shown() !== before) {
            this.redraw();
        }
    }

    // override
    cursolcheck() {
        return;
    }

    // The same for the style. Multicolor takes Surface's set and Composite takes Line's or Edge's (`lineE`).
    stylemode_check(styleSet, style) {
        const name = 'st_' + styleSet + style;
        // caneff: as submode_check (#923)
        if (TOOL_TABLE.styles[styleSet]?.some(([value]) => value === Number(style))) {
            setControl(name, 'checked', true);
            this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][1] = parseInt(style, 10);
            panel_pu.draw_panel(); // Panel update
        }
        this.set_custom_color(name);
    }

    // caneff: the directions Number mode can write in, in the order of Penpa+'s Orientation buttons (#919)
    static ORIENTATIONS = ['R', 'UR', 'U', 'UL', 'L', 'DL', 'D', 'DR'];

    set_orientation(direction) {
        if (Puzzle.ORIENTATIONS.includes(direction)) {
            this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][2] = direction;
        }
    }

    subsymbolmode(mode, skipredraw = false) {
        this.mode[this.mode.qa].symbol[0] = mode;
        // caneff: textContent, since a link's saved mode name is untrusted (#11).
        setControl("symmode_content", "textContent", mode); // caneff: #923
        if (this.custom_colors_on) {
            // set the custom color to the shape's own pick, else its default (#866)
            let cc = this.custom_colors[this.colour_key('symbol', mode)] || CustomColor.default_symbol_color(mode); // caneff: #866
            Puzzle.host.pickColour(cc); // caneff: #923
        }
        panel_pu.draw_panel();
        if (!skipredraw)
            this.redraw();
    }

    subcombimode(mode, skipredraw = false) {
        this.mode[this.mode.qa].combi[0] = mode;
        // caneff: textContent, since a link's saved mode name is untrusted (#11).
        setControl("combimode_content", "textContent", mode); // caneff: #923

        // Display line/edge style selector for appropriate modes
        let line_style = 'none',
            edge_style = 'none';
        if (mode === "linex" || mode === "lineox" || mode === "linedir" || mode === "yajilin" ||
            mode === "rassisillai" || mode === "tents")
            line_style = 'inline-block';
        else if (mode === "edgex" || mode === "edgexoi")
            edge_style = 'inline-block';
        setControlDisplay('style_line', line_style); // caneff: #923
        setControlDisplay('style_lineE', edge_style); // caneff: #923

        // Set default style for line/edge for older puzzle data
        if (this.mode[this.mode.qa].combi[1] === "") {
            if (line_style !== 'none') {
                this.mode[this.mode.qa].combi[1] = 3;
                this.stylemode_check('line', 3);
            } else if (edge_style !== 'none') {
                this.mode[this.mode.qa].combi[1] = 3;
                this.stylemode_check('lineE', 3);
            }
        }

        if (this.custom_colors_on) {
            // set the custom color to default
            let cc = CustomColor.default_combimode_color(mode);
            Puzzle.host.pickColour(cc); // caneff: #923
        }
        this.type = this.type_set();
        if (!skipredraw)
            this.redraw();
    }

    mode_qa(mode) {
        setControl(mode, 'checked', true); // caneff: #923
        this.mode.qa = mode;
        this.mode_set(this.mode[this.mode.qa].edit_mode); // includes redraw
        this.redraw(); //cursol
    }

    // caneff: `part` is the grid line style, the grid points or the outside frame, `value` the number Penpa+ gives each choice (#917)
    mode_grid(part, value) {
        const at = ["grid", "lat", "out"].indexOf(part);
        if (at !== -1) {
            this.mode.grid[at] = value;
        }
    }

    reset_selectedmode() {
        switch (this.mode[this.mode.qa].edit_mode) {
            case "surface":
            case "multicolor":
                this[this.mode.qa].surface = {};
                if (this.custom_colors_on) {
                    this[this.mode.qa + "_col"].surface = {};
                }
                break;
            case "line":
                if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] != "4") {
                    for (var i in this[this.mode.qa].line) {
                        if (this[this.mode.qa].line[i] !== 98) {
                            delete this[this.mode.qa].line[i];
                            if (this.custom_colors_on) {
                                delete this[this.mode.qa + "_col"].line[i];
                            }
                        }
                    }
                } else {
                    for (var i in this[this.mode.qa].line) {
                        if (this[this.mode.qa].line[i] === 98) {
                            delete this[this.mode.qa].line[i];
                            if (this.custom_colors_on) {
                                delete this[this.mode.qa + "_col"].line[i];
                            }
                        }
                    }
                }
                break;
            case "lineE":
                if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === "4") {
                    for (var i in this[this.mode.qa].lineE) {
                        if (this[this.mode.qa].lineE[i] === 98) {
                            delete this[this.mode.qa].lineE[i];
                            if (this.custom_colors_on) {
                                delete this[this.mode.qa + "_col"].lineE[i];
                            }
                        }
                    }
                } else if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === "5") {
                    this[this.mode.qa].deletelineE = {};
                    if (this.custom_colors_on) {
                        this[this.mode.qa + "_col"].deletelineE = {};
                    }
                } else {
                    for (var i in this[this.mode.qa].lineE) {
                        if (this[this.mode.qa].lineE[i] !== 98) {
                            delete this[this.mode.qa].lineE[i];
                            if (this.custom_colors_on) {
                                delete this[this.mode.qa + "_col"].lineE[i];
                            }
                        }
                    }
                }
                break;
            case "wall":
                this[this.mode.qa].wall = {};
                if (this.custom_colors_on) {
                    this[this.mode.qa + "_col"].wall = {};
                }
                break;
            case "number":
                if ((this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === "3") ||
                    (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === "9")) {
                    this[this.mode.qa].numberS = {};
                } else {
                    this[this.mode.qa].number = {};
                }
                break;
            case "symbol":
                this[this.mode.qa].symbol = {};
                if (this.custom_colors_on) {
                    this[this.mode.qa + "_col"].symbol = {};
                }
                break;
            case "sudoku":
                if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === "3") {
                    if (!isEmpty(this[this.mode.qa].number)) {
                        let keys = Object.keys(this[this.mode.qa].number);
                        for (var k = 0; k < keys.length; k++) {
                            if (this[this.mode.qa].number[keys[k]][2] === "5" || this[this.mode.qa].number[keys[k]][2] === "6") { // S or M
                                delete this[this.mode.qa].number[keys[k]];
                            }
                        }
                    }
                } else if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === "2") {
                    this[this.mode.qa].numberS = {};
                } else {
                    this[this.mode.qa].number = {};
                }
                break;
            case "cage":
                this[this.mode.qa].cage = {};
                this[this.mode.qa].killercages = [];
                if (this.custom_colors_on) {
                    this[this.mode.qa + "_col"].cage = {};
                }
                break;
            case "special":
                this[this.mode.qa][this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0]] = [];
                if (this.custom_colors_on) {
                    this[this.mode.qa + "_col"][this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0]] = [];
                }
                break;
        }
        this.redraw();
    }

    update_genre_tags(callid = 'none') {
        this.user_tags = Puzzle.host.genreTags(); // caneff: #924
        if (callid === 'none')
            this.redraw();
    }

    ///////SAVE/////////

    __export_text_shared(multisolution) {
        var text = "";
        text = this.gridtype + "," + this.nx.toString() + "," + this.ny.toString() + "," + this.size.toString() + "," +
            this.theta.toString() + "," + this.reflect.toString() + "," + this.canvasx + "," + this.canvasy + "," + this.center_n + "," + this.center_n0 + "," +
            this.sudoku[0].toString() + "," + this.sudoku[1].toString() + "," + this.sudoku[2].toString() + "," + this.sudoku[3].toString();

        // Puzzle title
        let titleinfo = this.share_info.title;
        text += "," + "Title: " + HEADER_TEXT.line.encode(titleinfo); // caneff: header text escapes live in header_text.js (#21)

        // Puzzle author
        let authorinfo = this.share_info.author;
        text += "," + "Author: " + HEADER_TEXT.line.encode(authorinfo); // caneff: header text escapes live in header_text.js (#21)

        // Puzzle Source
        text += "," + HEADER_TEXT.line.encode(this.share_info.source); // caneff: a comma shifts the header, so Source is escaped too (#21)

        // Puzzle Rules
        let ruleinfo = this.share_info.rules;
        text += "," + HEADER_TEXT.rules.encode(ruleinfo); // caneff: header text escapes live in header_text.js (#21)

        // Border button status
        let border_status = this.draw_edges ? 'ON' : 'OFF';
        text += "," + border_status;

        // Multi Solution status, it will be true only when generating solution checking
        text += "," + multisolution;

        // Background image
        text += "," + encrypt_data(JSON.stringify(this.bg_image_data_at_size())); // caneff: the image's numbers at this size (#874)

        return text + "\n";
    }

    __export_list_tab_shared() {
        var list = [];
        if (this.centerlist.length > 0) {
            list.push(this.centerlist[0]);
            for (var i = 1; i < this.centerlist.length; i++) {
                list.push(this.centerlist[i] - this.centerlist[i - 1]);
            }
        }
        var text = JSON.stringify(list) + "\n";

        // Copy the tab selector modes
        text += JSON.stringify(this.tab_set) + "\n";

        return text;
    }

    __export_version_shared(options = {}) {
        var text = "";

        if (!options.skipTimerPlaceholder) {
            text += JSON.stringify("x") + "\n"; // Dummy, to match the size of maketext_duplicate
        }

        text += JSON.stringify(options.comp ? "comp" : "x") + "\n";

        // Version
        text += JSON.stringify(this.version) + "\n";

        // Save submode/style/combi settings
        text += JSON.stringify(this.mode) + "\n";

        // Don't save theme setting in solving as solver might want his own theme, but having this placeholder to match the size with other url modes
        text += JSON.stringify("x") + "\n";

        // Custom Colors
        text += (this.custom_colors_on) ? "1\n" : "0\n";

        return text;
    }

    __get_answer_settings(type) {
        type = type || ""; // blank or "_or"

        // save answer check settings
        return Object.fromEntries(this.answer_check_boxes(type === "_or").map(id => [id, this.answer_check.has(id)]));
    }

    __export_solcheck_shared() {
        return JSON.stringify(this.__get_answer_settings()) + "\n";
    }

    __export_checker_shared() {
        var text = JSON.stringify(this.__get_answer_settings("_or")) + "\n";

        // Save genre tags
        text += JSON.stringify(this.user_tags); // caneff: the puzzle's tags, which a picker keeps in step (#923)

        return text;
    }

    __export_finalize_shared(text) {
        var puzzle_data = encrypt_data(text);
        return puzzle_data;
    }

    maketext_baseurl() {
        // Replace base URL with canonical github url if shortening, so links are still valid externally
        if (this.shorten_links &&
            (location.href.startsWith('http://localhost') || location.href.startsWith('file://')))
            return 'https://chinstrap45.github.io/penpa-edit/'; // caneff: share links point at the fork

        // This is to account for old links and new links together
        else if (location.hash)
            return location.href.split('#')[0];
        else
            return location.href.split('?')[0];
    }

    // caneff: a layer's line of a link, written with the named history stacks empty; the open puzzle keeps them (#922)
    __layer_without(layer, stacks) {
        const kept = stacks.map(name => this[layer][name].__a);
        stacks.forEach(name => this[layer][name].__a = []);
        const line = JSON.stringify(this[layer]);
        stacks.forEach((name, i) => this[layer][name].__a = kept[i]);
        return line;
    }

    maketext() {
        var text = this.__export_text_shared(false);

        text += JSON.stringify(this.space) + "\n";
        text += JSON.stringify(this.mode) + "\n";

        // No need to save replay information in edit link
        // caneff: the old code left the live replay emptied after making the link (#22)
        const history = Puzzle.host.keepsUndoOut() ? [] : Puzzle.HISTORY; // caneff: #923, #924
        text += this.__layer_without("pu_q", history) + "\n";
        text += this.__layer_without("pu_a", [...history, "command_replay"]) + "\n";

        text += this.__export_list_tab_shared();
        text += this.__export_solcheck_shared();
        text += this.__export_version_shared();

        // caneff: the colour replay went into the link and was never emptied (#22)
        text += this.__layer_without("pu_q_col", history) + "\n";
        text += this.__layer_without("pu_a_col", [...history, "command_replay"]) + "\n";

        text += this.__export_checker_shared();

        // Custom Answer Message
        if (this.mmode === "solve") {
            text += "\n" + false;
        } else {
            let custom_message = this.share_info.message;
            text += "\n" + custom_message.replace(/\n/g, '%2D').replace(/,/g, '%2C').replace(/&/g, '%2E').replace(/=/g, '%2F');
        }

        for (var i = 0; i < COMPRESS_SUB.length; i++) {
            text = text.split(COMPRESS_SUB[i][0]).join(COMPRESS_SUB[i][1]);
        }

        var url = this.maketext_baseurl();
        var ba = this.__export_finalize_shared(text);

        return url + "#m=edit&p=" + ba;
    }

    maketext_duplicate() {
        // if solution check exists, then read multisolution variable or else set to false
        let multi = this.solution ? this.multisolution : false;

        var text = this.__export_text_shared(multi);

        text += JSON.stringify(this.space) + "\n";
        text += JSON.stringify(this.mode) + "\n";

        // Retain undo in solve mode
        const answer = this.mmode === "solve" ? ["command_redo"] : [...Puzzle.HISTORY, "command_replay"];
        text += this.__layer_without("pu_q", Puzzle.HISTORY) + "\n";
        text += this.__layer_without("pu_a", answer) + "\n";

        text += this.__export_list_tab_shared();

        // Save timer
        if (this.mmode === "solve") {
            text += sw_timer.getTimeValues().toString(['days', 'hours', 'minutes', 'seconds', 'secondTenths']) + "\n";
        }

        text += this.__export_solcheck_shared();

        if (this.mmode !== "solve") {
            text += JSON.stringify("x") + "\n"; // dummy to compensate time saver for non solve cloning
        }

        text += this.__export_version_shared({
            skipTimerPlaceholder: true,
            comp: this.comp
        });

        text += this.__layer_without("pu_q_col", Puzzle.HISTORY) + "\n";
        text += this.__layer_without("pu_a_col", answer) + "\n";

        text += this.__export_checker_shared();

        // Custom Answer Message
        let custom_message = this.share_info.message;
        text += "\n" + custom_message.replace(/\n/g, '%2D').replace(/,/g, '%2C').replace(/&/g, '%2E').replace(/=/g, '%2F');

        for (var i = 0; i < COMPRESS_SUB.length; i++) {
            text = text.split(COMPRESS_SUB[i][0]).join(COMPRESS_SUB[i][1]);
        }

        var ba = encrypt_data(text);
        var url = this.maketext_baseurl();

        let solution_clone;
        // if solution exist then copy the solution as well
        if (this.solution) {
            if (this.multisolution) {
                solution_clone = JSON.stringify(this.solution);
            } else {
                solution_clone = this.solution;
            }
            var ba_s = encrypt_data(solution_clone);
            return url + "#m=edit&p=" + ba + "&a=" + ba_s;
        } else {
            return url + "#m=edit&p=" + ba;
        }
    }

    maketext_solve(type = "none") {
        // if solution check exists, then read multisolution variable or else set to false
        let multi = false;
        if (type === "answercheck") {
            this.checkall_status(); // this will update the multisolution status
            multi = this.multisolution;
        }

        var text = this.__export_text_shared(multi);

        text += JSON.stringify(this.space) + "\n";
        text += JSON.stringify(this.mode.grid) + "~" + JSON.stringify(this.mode["pu_a"]["edit_mode"]) + "~" + JSON.stringify(this.mode["pu_a"][this.mode["pu_a"]["edit_mode"]]) + "\n";

        text += this.__layer_without("pu_q", Puzzle.HISTORY) + "\n" + "\n";

        text += this.__export_list_tab_shared();
        text += this.__export_solcheck_shared();
        text += this.__export_version_shared();

        text += this.__layer_without("pu_q_col", Puzzle.HISTORY) + "\n" + "x" + "\n";

        text += this.__export_checker_shared();

        // Custom Answer Message
        if (type === "answercheck") {
            let custom_message = this.share_info.message;
            text += "\n" + custom_message.replace(/\n/g, '%2D').replace(/,/g, '%2C').replace(/&/g, '%2E').replace(/=/g, '%2F');
        } else {
            text += "\n" + false;
        }

        for (var i = 0; i < COMPRESS_SUB.length; i++) {
            text = text.split(COMPRESS_SUB[i][0]).join(COMPRESS_SUB[i][1]);
        }

        var url = this.maketext_baseurl();
        var ba = this.__export_finalize_shared(text);

        return url + "#m=solve&p=" + ba;
    }

    maketext_compsolve() {
        var text = this.__export_text_shared(false);

        text += JSON.stringify(this.space) + "\n";
        text += JSON.stringify(this.mode.grid) + "~" + JSON.stringify(this.mode["pu_a"]["edit_mode"]) + "~" + JSON.stringify(this.mode["pu_a"][this.mode["pu_a"]["edit_mode"]]) + "\n";

        text += this.__layer_without("pu_q", Puzzle.HISTORY) + "\n" + "\n";

        text += this.__export_list_tab_shared();
        text += this.__export_solcheck_shared();
        text += this.__export_version_shared({
            comp: true
        });

        text += this.__layer_without("pu_q_col", Puzzle.HISTORY) + "\n" + "x" + "\n";

        text += this.__export_checker_shared();

        // Custom Answer Message
        text += "\n" + false;

        for (var i = 0; i < COMPRESS_SUB.length; i++) {
            text = text.split(COMPRESS_SUB[i][0]).join(COMPRESS_SUB[i][1]);
        }

        var url = this.maketext_baseurl();
        var ba = this.__export_finalize_shared(text);

        return url + "#m=solve&p=" + ba;
    }

    maketext_solve_solution() {
        var text_head = this.maketext_solve("answercheck");
        var text;
        text = JSON.stringify(this.make_solution());

        var ba = encrypt_data(text);
        return text_head + "&a=" + ba;
    }

    maketext_replay() {
        var text_head = pu.maketext_solve();

        // encrypt the data
        var replay, replay_arr;
        replay_arr = [...pu["pu_a"]["command_replay"].__a];
        try {
            replay = encrypt_data(JSON.stringify(replay_arr.reverse()));
        } catch (err) {
            replay = "penpaerror";
        }
        if (replay == null || replay == "") {
            replay = "penpaerror-replayisblank";
        }

        // puzzle info
        var puzzle_info = encrypt_data(JSON.stringify({
            'sname': this.share_info.solver,
            'stime': sw_timer.getTimeValues().toString(['days', 'hours', 'minutes', 'seconds', 'secondTenths'])
        }));

        return text_head + "&q=" + puzzle_info + "&r=" + replay;
    }

    // caneff: the boxes of one column of the answer check, `or` the Several answers one (#916)
    answer_check_boxes(or) {
        return Puzzle.ANSWER_CHECK_BOXES.filter(id => id.startsWith('sol_or_') === or);
    }

    answer_check_ticked(or) {
        return this.answer_check_boxes(or).filter(id => this.answer_check.has(id));
    }

    // caneff: sets one column as a link's JSON says it, a box it does not name being unticked (#916)
    load_answer_check(or, ticked) {
        this.answer_check_boxes(or).forEach(id => ticked[id] ? this.answer_check.add(id) : this.answer_check.delete(id));
    }

    checkall_status() {
        // See if user selected any particular setting; a "OR" one counts for multisolution only while no "AND" one is ticked
        const none_and = this.answer_check_ticked(false).length === 0;
        this.multisolution = none_and && this.answer_check_ticked(true).length > 0;
        return none_and && !this.multisolution;
    }

    get_answercheck_settings() {
        var answercheck_opt = [],
            message = "<b style=\"color:blue\">" + PenpaText.get('solution_checker_all') + "</b><ul>";

        // loop through and check if any "AND" settings are selected
        let prev_opt = "";
        for (const id of this.answer_check_ticked(false)) {
            // ignore initial characters "sol_"
            var opt = answercheck_opt_conversion[id.substring(4)];
            if (opt.length !== 0 && opt != prev_opt) {
                answercheck_opt.push(opt);
                message += "<li>" + PenpaText.get(`answer_check_${opt}`) + "</li>";
            }
            prev_opt = opt;
        }
        message += "</ul>";

        // If answercheck list is 0, it means, no "AND" option was selected
        if (answercheck_opt.length === 0) {
            message = "<b style=\"color:blue\">" + PenpaText.get('solution_checker_one') + "</b><ul>";
            // loop through and check if any "OR" settings are selected
            for (const id of this.answer_check_ticked(true)) {
                // ignore initial characters "sol_or_"
                let opt = answercheck_opt_conversion[id.substring(7)];
                if (opt.length !== 0 && opt != prev_opt) {
                    answercheck_opt.push(opt);
                    message += "<li>" + PenpaText.get(`answer_check_${opt}`) + "</li>";
                }
                prev_opt = opt;
            }
            message += "</ul>";
        }

        var obj = new Object();
        obj.answercheck_opt = answercheck_opt;
        obj.message = message;
        return obj;
    }

    get_surface_solution(surface_exact) {
        let solution = [];
        let pu = this.pu_a;
        for (var i in pu.surface) {
            // Exact surface colors
            if (surface_exact) {
                // Make the solution slightly smaller by adding multicolor directly into the parent array
                if (Array.isArray(pu.surface[i]))
                    solution.push([parseInt(i), ...pu.surface[i]]);
                else
                    solution.push([parseInt(i), pu.surface[i]]);
                continue;
            }
            // 1 is DG, 8 is GR, 3 is LG, 4 is BL
            let accepted_shades = [1, 3, 4, 8];

            if (this.pu_q.surface[i] && (accepted_shades.includes(this.pu_q.surface[i]))) {
                // ignore the shading if already in problem mode
            } else if (accepted_shades.includes(pu.surface[i])) {
                solution.push(i);
            }
        }
        return solution;
    }

    get_line_solution(line_ignore, line_exact) {
        let pu = this.pu_a;
        let solution = [];

        // Make a helper function to add an individual line segment based on the options chosen
        let check_line = (i, type) => {
            let l = pu[type][i];

            if (line_exact) {
                if (i.includes(',')) {
                    solution.push(i + "," + l);
                }
                return;
            }

            // Ignore "given" line segments (those which were present in the
            // original puzzle in any of a few specific styles)
            let lq = this.pu_q[type][i];
            if (line_ignore && lq && this.ignored_line_types[lq]) {
                return;
            }

            // Look for green or double lines, or if the user has ignored styles,
            // double or anything-but-double (making sure that this is an actual
            // segment and not an X or something)
            if (l === 3 || (this.ignore_line_style && l !== 30 && i.includes(',')))
                solution.push(i + ",1");
            else if (l === 30)
                solution.push(i + ",2");
        };

        for (var i in pu.line) {
            // Ignoring the half cells standred line marks
            // [ZW] Not sure about the logic for this either, why is this only
            // done if "ignore given line segments" is *not* checked?
            if (!line_ignore) {
                let cells = i.split(",");
                if (this.cellsoutsideFrame.includes(parseInt(cells[0])) &&
                    this.cellsoutsideFrame.includes(parseInt(cells[1]))) {
                    continue;
                }
            }
            check_line(i, 'line');
        }

        return solution;
    }

    get_edge_solution(edge_ignore, edge_exact) {
        let pu = this.pu_a;
        let solution = [];
        // Make a helper function to add an individual line segment based on the options chosen
        let check_edge = (i, type) => {
            let l = pu[type][i];

            if (edge_exact) {
                if (i.includes(',')) {
                    solution.push(i + "," + l);
                }
                return;
            }

            if (edge_ignore) {
                // ignore the edge if its on the border (suitable for araf, pentominous type of puzzles)
                if ((this.frame[i] && this.frame[i] === 2) ||
                    (this["pu_q"][type][i] && this["pu_q"][type][i] === 2))
                    return;
            }

            // Look for green or double edges, or if the user has ignored styles,
            // double or anything-but-double (making sure that this is an actual
            // segment and not an X or something)
            if (l === 3 || (this.ignore_line_style && l !== 30 && i.includes(',')))
                solution.push(i + ",1");
            else if (l === 30)
                solution.push(i + ",2");
        };

        for (var i in pu.lineE)
            check_edge(i, 'lineE');

        let found = this.user_tags.some(r => this.surface_2_edge_types.includes(r)); // caneff: #923
        if (found && this.gridtype === 'square') {
            // find out the grid position using the frame data
            // Note this section of code will work only if thick border frame exists
            // caneff: always measured; the cached bounds went stale once the board was resized
            {
                // Find top left corner and bottom right corner
                let topleft = 9999,
                    bottomright = 0,
                    numbers;
                for (var i in this.frame) {
                    if (i in this.pu_q.deletelineE) {
                        continue;
                    }
                    numbers = i.split(",");
                    if (topleft >= parseInt(numbers[0])) {
                        topleft = parseInt(numbers[0]);
                    }
                    if (bottomright <= parseInt(numbers[1])) {
                        bottomright = parseInt(numbers[1]);
                    }
                }
                // finding row and column indices
                let pointA, pointB;
                pointA = topleft - (this.nx0 * this.ny0);
                this.col_start = (pointA % this.nx0) - 1; //column
                this.row_start = parseInt(pointA / this.nx0) - 1; //row
                pointB = bottomright - (this.nx0 * this.ny0);
                this.col_end = (pointB % this.nx0) - 1; //column
                this.row_end = parseInt(pointB / this.nx0) - 1; //row
            }

            let present_cell, right_cell, down_cell;
            for (var j = 2 + this.row_start; j < this.row_end + 2; j++) {
                for (var i = 2 + this.col_start; i < this.col_end + 2; i++) {
                    present_cell = i + j * (this.nx0);
                    right_cell = present_cell + 1;
                    down_cell = Math.max(...this.point[present_cell].adjacent);
                    if (i != this.col_end + 1) {
                        if (pu.surface[present_cell] &&
                            pu.surface[right_cell] &&
                            (pu.surface[present_cell] !== pu.surface[right_cell])) {
                            let imp_edge = this.point[present_cell].surround[1] + ',' + this.point[present_cell].surround[2];
                            if (this["pu_q"].lineE[imp_edge] && this["pu_q"].lineE[imp_edge] === 2) {
                                // ignore given edges
                            } else {
                                solution.push(imp_edge + ',1');
                            }
                        }
                    }
                    if (j != this.row_end + 1) {
                        if (pu.surface[present_cell] &&
                            pu.surface[down_cell] &&
                            (pu.surface[present_cell] !== pu.surface[down_cell])) {
                            let imp_edge = this.point[present_cell].surround[3] + ',' + this.point[present_cell].surround[2];
                            if (this["pu_q"].lineE[imp_edge] && this["pu_q"].lineE[imp_edge] === 2) {
                                // ignore given edges
                            } else {
                                solution.push(imp_edge + ',1');
                            }
                        }
                    }
                }
            }
        }
        // Remove duplicates
        return [...new Set(solution)];
    }

    // caneff: the numbers an answer reads, for both answer kinds (#921)
    get_number_solution() {
        const output = [];
        const entered = (number) => number[1] === 2 || number[1] === 8 || number[1] === 9 || number[1] === 10; // Green, light blue, dark blue or red
        const normal = (number) => number[2] === "1" || number[2] === "5" || number[2] === "6" || number[2] === "10"; // Normal, M, S or L
        const tags = this.user_tags; // caneff: the puzzle's tags, which the picker keeps in step (#923)
        for (const i in this.pu_a.number) {
            const given = this.pu_q.number[i];
            // (Black) and (Normal or L) in Problem mode are ignored
            if (given && given[1] === 1 && (given[2] === "1" || given[2] === "10")) continue;
            const number = this.pu_a.number[i];
            // Sudoku only one number and multiple digits in same cell should not be considered, this is for single digit obtained from candidate submode
            if (number[2] === "7") {
                if (entered(number)) {
                    const digits = [];
                    for (let j = 0; j < 10; j++) {
                        if (number[0][j] === 1) digits.push(j + 1);
                    }
                    if (digits.length === 1) output.push(i + "," + digits[0]);
                }
            } else if (!isNaN(number[0]) || !number[0].match(/[^A-Za-z]+/)) {
                if (entered(number) && normal(number)) {
                    if (!tags.includes("alphabet")) {
                        output.push(i + "," + number[0]);
                    } else if (number[0].match(/[a-zA-Z]/g)) {
                        output.push(i + "," + number[0].toLowerCase());
                    }
                }
            } else if (tags.includes("non-alphanumeric") && entered(number) && normal(number)) {
                output.push(i + "," + number[0]);
            }
        }

        // Tight Fit Sudoku
        if (tags.includes("tightfit")) {
            for (const i in this.pu_a.numberS) {
                const number = this.pu_a.numberS[i];
                if ((!isNaN(number[0]) || !number[0].match(/[^A-Za-z]+/)) && entered(number)) {
                    output.push(i + "," + number[0]);
                }
            }
        }
        return output;
    }

    get_wall_solution() {
        return Object.keys(this.pu_a.wall).filter(i => this.pu_a.wall[i] === 3);
    }

    get_square_solution() {
        return Object.keys(this.pu_a.symbol).filter(i => this.pu_a.symbol[i][0] === 2 && this.pu_a.symbol[i][1] === "square_LL");
    }

    // caneff: the symbols of the boxes `asks` answers true for, each written by `entry` (#921)
    get_symbol_solution(asks, entry) {
        const output = [];
        for (const i in this.pu_a.symbol) {
            const [value, name] = this.pu_a.symbol[i];
            for (const [box, symbol, counts, letter] of Puzzle.ANSWER_SYMBOLS) {
                if (name === symbol && asks(box) && counts(value)) output.push(entry(i, value, box, letter));
            }
        }
        return output;
    }

    // caneff: One answer collects six lists (shading, line, edge, wall, number, symbol) from the ticked boxes, or from every layer when
    // none is ticked; Several answers collects one list per ticked box. The two count symbols, lines and shading differently (#722).
    make_solution() {
        const checkall = this.checkall_status();
        const has = (box) => this.answer_check.has("sol_" + box);
        const collect = (box, ignore) => {
            switch (box) {
                case "surface":
                    return this.get_surface_solution(false);
                case "surface_exact":
                    return this.get_surface_solution(true);
                case "number":
                    return this.get_number_solution();
                case "loopline":
                    return this.get_line_solution(ignore, false);
                case "loopline_exact":
                    return this.get_line_solution(ignore, true);
                case "loopedge":
                    return this.get_edge_solution(ignore, false);
                case "loopedge_exact":
                    return this.get_edge_solution(ignore, true);
                case "wall":
                    return this.get_wall_solution();
                case "square":
                    return this.get_square_solution();
                default:
                    return this.get_symbol_solution(other => other === box, (i, value) => box === "math" ? i + "," + value : i);
            }
        };

        if (this.multisolution) {
            // A Several answers box is its One answer box's id with "or_" in it, and always ignores the given lines and edges
            return this.answer_check_ticked(true).map(id => collect(id.slice("sol_or_".length), true).sort());
        }

        const asks = (...boxes) => checkall || boxes.some(has);
        const sol = [[], [], [], [], [], []];
        if (asks("surface", "surface_exact")) {
            sol[0] = collect(has("surface_exact") ? "surface_exact" : "surface");
        }
        // Why on earth is this put in the same list as the surface information?
        if (asks("square")) {
            sol[0] = sol[0].concat(collect("square").filter(i => !sol[0].includes(i)));
        }
        if (asks("loopline", "loopline_exact", "ignoreloopline")) {
            sol[1] = collect(has("loopline_exact") ? "loopline_exact" : "loopline", has("ignoreloopline"));
        }
        if (asks("loopedge", "loopedge_exact", "ignoreborder")) {
            // for newer links, if loop edge is selected, automatically ignore the given border/edge elements
            const ignore = has("ignoreborder") || (!checkall && this.version_gt(2, 26, 20));
            sol[2] = collect(has("loopedge_exact") ? "loopedge_exact" : "loopedge", ignore);
        }
        if (asks("wall")) {
            sol[3] = collect("wall");
        }
        if (asks("number")) {
            sol[4] = collect("number");
        }
        sol[5] = this.get_symbol_solution(asks, (i, value, box, letter) => i + "," + (box === "star" ? 1 : value) + letter);
        return sol.map(list => list.sort());
    }

    getregiondata(row_size, col_size, mode = "pu_q", alphabetical = true) {
        // caneff: "full" mode counts rows and columns from the grid's corner, inside any blank margin, not from the board's (#637).
        const [margin_top, , margin_left] = mode === "full" ? this.space : [0, 0, 0];
        // Regions
        var counter = 0;
        var cell_matrix = [];
        var up_matrix = [];
        var right_matrix = [];

        for (var i = 0; i < row_size; i++) {
            cell_matrix[i] = new Array(parseInt(col_size)).fill(0);
        }
        for (var i = 0; i < (parseInt(row_size) + 1); i++) {
            up_matrix[i] = new Array(parseInt(col_size)).fill(0);
        }
        for (var i = 0; i < (row_size); i++) {
            right_matrix[i] = new Array(parseInt(col_size) + 1).fill(0);
        }

        if (mode === "pu_q") {
            var edge_elements = [this.pu_q.lineE];
            var supportstyles = [2, 21];
        } else if (mode === "pu_a") {
            var edge_elements = [this.pu_a.lineE];
            var supportstyles = [3];
        }
        // Full mode: accept edges of any normal style and from both problem/solution mode
        else if (mode === "full") {
            var edge_elements = [this.pu_q.lineE, this.pu_a.lineE];
            var supportstyles = [2, 3, 4, 5, 8, 9, 21];
        }

        // Setup Edge Matrices
        var pointA, pointA_x, pointA_y, edge, points;
        for (let edge_map of edge_elements) {
            for (edge in edge_map) {
                // If black edge or thicker edge in problem, green edge in solution
                if (supportstyles.includes(edge_map[edge])) {
                    points = edge.split(',');
                    pointA = Number(points[0]) - (this.nx0 * this.ny0);
                    pointA_x = (pointA % this.nx0) - margin_left; //column
                    pointA_y = parseInt(pointA / this.nx0) - margin_top; //row
                    if (mode === "full" && !right_matrix[pointA_y - 1]) continue; // caneff: no such row to write to; a column outside the grid is never read
                    if ((Number(points[1]) - Number(points[0])) === 1) {
                        // data for up matrix
                        up_matrix[pointA_y - 1][pointA_x - 1] = 1;
                    } else {
                        right_matrix[pointA_y - 1][pointA_x - 1] = 1;
                    }
                }
            }
        }

        // Check Frame
        for (edge in this.frame) {
            // If black edge
            if (this.frame[edge] === 2) {
                points = edge.split(',');
                pointA = Number(points[0]) - (this.nx0 * this.ny0);
                pointA_x = (pointA % this.nx0) - margin_left; //column
                pointA_y = parseInt(pointA / this.nx0) - margin_top; //row
                if (mode === "full" && !right_matrix[pointA_y - 1]) continue; // caneff: no such row to write to; a column outside the grid is never read
                if ((Number(points[1]) - Number(points[0])) === 1) {
                    // data for up matrix
                    up_matrix[pointA_y - 1][pointA_x - 1] = 1;
                } else {
                    right_matrix[pointA_y - 1][pointA_x - 1] = 1;
                }
            }
        }

        // Define regions using numbers
        // Loop through each cell
        for (var i = 0; i < row_size; i++) {
            for (var j = 0; j < col_size; j++) {
                // first row doesnt have up
                if (i === 0) {
                    // 0,0 is starting reference
                    if (j > 0) {
                        if (right_matrix[i][j] === 0) {
                            cell_matrix[i][j] = cell_matrix[i][j - 1];
                        } else {
                            counter++;
                            cell_matrix[i][j] = counter;
                        }
                    }
                } else {
                    // UP
                    if (up_matrix[i][j] === 0) {
                        if (j > 0) {
                            // Change all connected cells to this new value
                            for (var k = 0; k <= i; k++) {
                                for (var m = 0; m < col_size; m++) {
                                    if (cell_matrix[k][m] === cell_matrix[i][j]) {
                                        cell_matrix[k][m] = cell_matrix[i - 1][j];
                                    }
                                }
                            }
                        }
                        cell_matrix[i][j] = cell_matrix[i - 1][j];
                    } else {
                        counter++;
                        if (j > 0) {
                            // Change all connected cells to this new value
                            for (var k = 0; k <= i; k++) {
                                for (var m = 0; m < col_size; m++) {
                                    if (cell_matrix[k][m] === cell_matrix[i][j]) {
                                        cell_matrix[k][m] = counter;
                                    }
                                }
                            }
                        }
                        cell_matrix[i][j] = counter;
                    }
                    // RIGHT
                    if (j < (col_size) - 1) {
                        if (right_matrix[i][j + 1] === 0) {
                            cell_matrix[i][j + 1] = cell_matrix[i][j];
                        } else {
                            counter++;
                            cell_matrix[i][j + 1] = counter;
                        }
                    }
                }
            }
        }

        // Find unique numbers
        var unique_nums = [];
        for (var i = 0; i < row_size; i++) {
            for (var j = 0; j < col_size; j++) {
                if (unique_nums.indexOf(cell_matrix[i][j]) === -1) {
                    unique_nums.push(cell_matrix[i][j]);
                }
            }
        }
        var size_unique_nums = unique_nums.length;
        var cell_char;

        for (var k = 0; k < size_unique_nums; k++) {
            if (alphabetical) {
                // Loop through each region to convert to Alphabet
                // Temporary solution, but later find efficient way
                // 26 alphabets and then cycle
                cell_char = String.fromCharCode(65 + (k % 26));
            } else {
                // Just return a numeric matrix with all regions being
                // unique.
                cell_char = k;
            }
            for (var i = 0; i < row_size; i++) {
                for (var j = 0; j < col_size; j++) {
                    if (cell_matrix[i][j] === unique_nums[k]) {
                        cell_matrix[i][j] = cell_char;
                    }
                }
            }
        }
        return cell_matrix;
    }

    // `stacks` is the layer's own history; `pu_mode` is where a step's data lives, which for an answer layer's deletelineE is pu_q.
    undo(replay = false) {
        var pu_mode = this.mode.qa;
        const answer = pu_mode !== "pu_q";
        const stacks = this[pu_mode];
        const stacks_col = this[pu_mode + "_col"];
        var undocounter = 1;
        let groupindex;
        while (undocounter !== 0) {
            var a = stacks.command_undo.pop(); /*a[0]:list_name,a[1]:point_number,a[2]:value, a[4]: groupindex (optional)*/
            var a_col = stacks_col.command_undo.pop();
            if (a && a[4]) { // If part of group undo
                if (!groupindex) {
                    groupindex = a[4];
                }
                if (a[4] != groupindex) { // If part of different group, stop
                    stacks.command_undo.push(a);
                    if (a_col) {
                        stacks_col.command_undo.push(a_col);
                    }
                    break;
                }
            } else if (!groupindex) {
                undocounter = 0;
            } else { // group undo is done, stop
                if (a) {
                    stacks.command_undo.push(a);
                }
                if (a_col) {
                    stacks_col.command_undo.push(a_col);
                }
                break;
            }
            if (a) {
                var a_replay = [...a];
                if (a_col) {
                    var a_col_replay = [...a_col];
                }
                // counter and timestamp
                var a_45 = [],
                    a_4 = []; // for color array
                if (typeof a[4] !== "undefined" && typeof a[5] !== "undefined") {
                    a_45 = [a[4], a[5]];
                    a_4 = [a[4]];
                } else if (typeof a[4] !== "undefined") {
                    a_45 = [a[4]];
                    a_4 = [a[4]];
                }
                if ((a[0] === "thermo" ||
                    a[0] === "nobulbthermo" ||
                    a[0] === "arrows" ||
                    a[0] === "direction" ||
                    a[0] === "squareframe" ||
                    a[0] === "polygon" ||
                    a[0] === "killercages") && a[1] === -1) {
                    if (this[pu_mode][a[0]].length > 0) {
                        stacks.command_redo.push([a[0], a[1], this[pu_mode][a[0]].pop(), pu_mode].concat(a_45));
                        if (a_col) {
                            stacks_col.command_redo.push([a_col[0], a_col[1], this[pu_mode + "_col"][a_col[0]].pop(), pu_mode + "_col"].concat(a_4));
                        }
                    }
                } else if (a[0] === "move") { //a[0]:move a[1]:point_from a[2]:point_to
                    for (var i in a[1]) {
                        if (a[1][i] != a[2]) {
                            this[pu_mode][i][a[1][i]] = this[pu_mode][i][a[2]];
                            delete this[pu_mode][i][a[2]];
                            if (a_col) {
                                this[pu_mode + "_col"][i][a_col[1][i]] = this[pu_mode + "_col"][i][a_col[2]];
                                delete this[pu_mode + "_col"][i][a_col[2]];
                            }
                        }
                    }
                    stacks.command_redo.push([a[0], a[1], a[2], pu_mode].concat(a_45));
                    if (a_col) {
                        stacks_col.command_redo.push([a_col[0], a_col[1], a_col[2], pu_mode + "_col"].concat(a_4));
                    }
                } else {
                    if (answer && a[0] === "deletelineE") {
                        pu_mode = "pu_q";
                    }
                    if (this[pu_mode][a[0]][a[1]]) { //symbol etc
                        stacks.command_redo.push([a[0], a[1], this[pu_mode][a[0]][a[1]], pu_mode].concat(a_45));
                        if (a_col) {
                            stacks_col.command_redo.push([a_col[0], a_col[1], this[pu_mode + "_col"][a_col[0]][a_col[1]], pu_mode + "_col"].concat(a_4));
                        }
                    } else {
                        stacks.command_redo.push([a[0], a[1], null, pu_mode].concat(a_45));
                        if (a_col) {
                            stacks_col.command_redo.push([a_col[0], a_col[1], null, pu_mode + "_col"].concat(a_4));
                        }
                    }

                    if (a[2]) {
                        this[pu_mode][a[0]][a[1]] = JSON.parse(a[2]); //JSON.parse with decode
                        a_replay[2] = JSON.parse(a[2]);
                        if (a_col) {
                            if (a_col[2]) {
                                this[pu_mode + "_col"][a_col[0]][a_col[1]] = JSON.parse(a_col[2]); //JSON.parse with decode
                                a_col_replay[2] = JSON.parse(a_col[2]);
                            } else {
                                this[pu_mode + "_col"][a_col[0]][a_col[1]] = null;
                            }
                        }
                    } else {
                        delete this[pu_mode][a[0]][a[1]];
                        if (a_col) {
                            delete this[pu_mode + "_col"][a_col[0]][a_col[1]];
                        }
                    }
                }

                if (answer && !replay) {
                    // Introducing timestamp for live replay (in milli seconds)
                    let timestamp = parseInt(sw_timer.getTotalTimeValues().toString(['secondTenths'])) * 100;
                    if (timestamp > this.replaycutoff) {
                        timestamp = null;
                    }

                    // Save the record
                    a_replay[5] = timestamp;
                    stacks.command_replay.push(a_replay);
                    if (a_col) {
                        a_col_replay[5] = timestamp;
                        stacks_col.command_replay.push(a_col_replay);
                    }
                }
            }
        }
        this.redraw();
    }

    redo(replay = false) {
        var pu_mode = this.mode.qa;
        const answer = pu_mode !== "pu_q";
        const stacks = this[pu_mode];
        const stacks_col = this[pu_mode + "_col"];
        var redocounter = 1;
        let groupindex;
        while (redocounter !== 0) {
            var a = stacks.command_redo.pop();
            var a_col = stacks_col.command_redo.pop();
            if (a && a[4]) { // if part of group redo
                if (!groupindex) {
                    groupindex = a[4];
                }
                if (a[4] != groupindex) { // if part of different group, stop
                    stacks.command_redo.push(a);
                    if (a_col) {
                        stacks_col.command_redo.push(a_col);
                    }
                    break;
                }
            } else if (!groupindex) {
                redocounter = 0;
            } else { // group redo is done, stop
                if (a) {
                    stacks.command_redo.push(a);
                }
                if (a_col) {
                    stacks_col.command_redo.push(a_col);
                }
                break;
            }
            if (a) {
                // counter and timestamp
                var a_45 = [],
                    a_4 = []; // for color array
                if (typeof a[4] !== "undefined" && typeof a[5] !== "undefined") {
                    a_45 = [a[4], a[5]];
                    a_4 = [a[4]];
                } else if (typeof a[4] !== "undefined") {
                    a_45 = [a[4]];
                    a_4 = [a[4]];
                }
                if ((a[0] === "thermo" ||
                    a[0] === "nobulbthermo" ||
                    a[0] === "arrows" ||
                    a[0] === "direction" ||
                    a[0] === "squareframe" ||
                    a[0] === "polygon" ||
                    a[0] === "killercages") && a[1] === -1) {
                    stacks.command_undo.push([a[0], a[1], null, pu_mode].concat(a_45));
                    this[pu_mode][a[0]].push(a[2]);
                    if (a_col) {
                        stacks_col.command_undo.push([a_col[0], a_col[1], null, pu_mode + "_col"].concat(a_4));
                        this[pu_mode + "_col"][a_col[0]].push(a_col[2]);
                    }
                } else if (a[0] === "move") { //a[0]:move a[1]:point_from a[2]:point_to
                    for (var i in a[1]) {
                        if (a[1][i] != a[2]) {
                            this[pu_mode][i][a[2]] = this[pu_mode][i][a[1][i]];
                            delete this[pu_mode][i][a[1][i]];
                            if (a_col) {
                                this[pu_mode + "_col"][i][a_col[2]] = this[pu_mode + "_col"][i][a_col[1][i]];
                                delete this[pu_mode + "_col"][i][a_col[1][i]];
                            }
                        }
                    }
                    stacks.command_undo.push([a[0], a[1], a[2], pu_mode].concat(a_45));
                    if (a_col) {
                        stacks_col.command_undo.push([a_col[0], a_col[1], a_col[2], pu_mode + "_col"].concat(a_4));
                    }
                } else {
                    if (answer && a[0] === "deletelineE") {
                        pu_mode = "pu_q";
                    }
                    if (this[pu_mode][a[0]][a[1]]) {
                        stacks.command_undo.push([a[0], a[1], JSON.stringify(this[pu_mode][a[0]][a[1]]), pu_mode].concat(a_45));
                        if (a_col) {
                            stacks_col.command_undo.push([a_col[0], a_col[1], JSON.stringify(this[pu_mode + "_col"][a_col[0]][a_col[1]]), pu_mode + "_col"].concat(a_4));
                        }
                    } else {
                        stacks.command_undo.push([a[0], a[1], null, pu_mode].concat(a_45));
                        if (a_col) {
                            stacks_col.command_undo.push([a_col[0], a_col[1], null, pu_mode + "_col"].concat(a_4));
                        }
                    }
                    if (a[2]) {
                        this[pu_mode][a[0]][a[1]] = a[2];
                        if (a_col) {
                            this[pu_mode + "_col"][a_col[0]][a_col[1]] = a_col[2];
                        }
                    } else {
                        delete this[pu_mode][a[0]][a[1]];
                        if (a_col) {
                            delete this[pu_mode + "_col"][a_col[0]][a_col[1]];
                        }
                    }
                }

                if (answer && !replay) {
                    // Introducing timestamp for live replay (in milli seconds)
                    let timestamp = parseInt(sw_timer.getTotalTimeValues().toString(['secondTenths'])) * 100;
                    if (timestamp > this.replaycutoff) {
                        timestamp = null;
                    }

                    // Save the record
                    a[5] = timestamp;
                    stacks.command_replay.push(a);
                    if (a_col) {
                        a_col[5] = timestamp;
                        stacks_col.command_replay.push(a_col);
                    }
                }
            }
        }
        this.redraw();
    }


    record(arr, num, groupcounter = 0) {
        const pu_mode = this.mode.qa;
        const answer = pu_mode !== "pu_q";
        const stacks = this[pu_mode];
        const stacks_col = this[pu_mode + "_col"];
        // The answer layer's entries always carry the group and a timestamp slot; the question layer's carry a group only when there is one.
        const group = (answer || groupcounter !== 0) ? [groupcounter] : [];
        const timestamp = answer ? [null] : [];
        const push = (a1, a2, a2_col, store, group_of_entry = group) => {
            stacks.command_undo.push([arr, a1, a2, store, ...group_of_entry, ...timestamp]);
            stacks_col.command_undo.push([arr, a1, a2_col, store + "_col", ...group_of_entry]);
        };
        if ((arr === "thermo" || arr === "nobulbthermo" || arr === "arrows" || arr === "direction" || arr === "squareframe" || arr === "killercages") && num === -1) {
            // killer cages always have groupcounter passed
            push(num, null, null, pu_mode, (answer || arr === "killercages") ? [groupcounter] : []);
        } else if (arr === "move") {
            push(num[0], num[1], num[1], pu_mode); //num[0]:start_point num[1]:to_point
        } else {
            const store = (answer && arr === "deletelineE") ? "pu_q" : pu_mode; // caneff: deletelineE lives in pu_q
            const value = this[store][arr][num];
            if (value) {
                const json = JSON.stringify(value); // Array is also recorded in JSON
                const color_json = (store === pu_mode && penpa_modes[this.gridtype].customcolor.includes(penpa_modes_map[arr])) ? JSON.stringify(this[store + "_col"][arr][num]) : json;
                push(num, json, color_json, store);
            } else {
                push(num, null, null, store);
            }
        }
        stacks.command_redo = new Stack();
        stacks_col.command_redo = new Stack();
    }

    record_replay(arr, num, groupcounter = 0) {
        if (this.mode.qa === "pu_a") {
            // Introducing timestamp for live replay (in milli seconds)
            let timestamp = parseInt(sw_timer.getTotalTimeValues().toString(['secondTenths'])) * 100;
            if (timestamp > this.replaycutoff) {
                timestamp = null;
            }
            if ((arr === "thermo" || arr === "nobulbthermo" || arr === "arrows" || arr === "direction" || arr === "squareframe" || arr === "killercages") && num === -1) {
                this.pu_a.command_replay.push([arr, num, null, this.mode.qa, groupcounter, timestamp]);
                this.pu_a_col.command_replay.push([arr, num, null, this.mode.qa + "_col", groupcounter]);
            } else if (arr === "move") {
                this.pu_a.command_replay.push([arr, num[0], num[1], this.mode.qa, groupcounter, timestamp]); //num[0]:start_point num[1]:to_point
                this.pu_a_col.command_replay.push([arr, num[0], num[1], this.mode.qa + "_col", groupcounter]); //num[0]:start_point num[1]:to_point
            } else if (arr === "deletelineE") {
                if (this.pu_q[arr][num]) { // caneff: deletelineE lives in pu_q
                    this.pu_a.command_replay.push([arr, num, JSON.stringify(this.pu_q[arr][num]), "pu_q", groupcounter, timestamp]); // Array is also recorded in JSON
                    this.pu_a_col.command_replay.push([arr, num, JSON.stringify(this.pu_q[arr][num]), "pu_q_col", groupcounter]); // Array is also recorded in JSON // caneff: the group id is part of the entry
                } else {
                    this.pu_a.command_replay.push([arr, num, null, "pu_q", groupcounter, timestamp]);
                    this.pu_a_col.command_replay.push([arr, num, null, "pu_q_col", groupcounter]);
                }
            } else {
                if (this.pu_a[arr][num]) {
                    this.pu_a.command_replay.push([arr, num, structuredClone(this.pu_a[arr][num]), this.mode.qa, groupcounter, timestamp]); // Array is also recorded in JSON
                    if (penpa_modes[this.gridtype].customcolor.includes(penpa_modes_map[arr])) {
                        this.pu_a_col.command_replay.push([arr, num, structuredClone(this.pu_a_col[arr][num]), this.mode.qa + "_col", groupcounter]); // Array is also recorded in JSON
                    } else {
                        this.pu_a_col.command_replay.push([arr, num, structuredClone(this.pu_a[arr][num]), this.mode.qa + "_col", groupcounter]); // Array is also recorded in JSON
                    }
                } else {
                    this.pu_a.command_replay.push([arr, num, null, this.mode.qa, groupcounter, timestamp]);
                    this.pu_a_col.command_replay.push([arr, num, null, this.mode.qa + "_col", groupcounter]);
                }
            }
        }
    }

    set_value(prop, key, value, color_value = undefined) {
        this.record(prop, key, this.undoredo_counter);
        this[this.mode.qa][prop][key] = value;
        // Set or delete the color value if given
        if (color_value === null)
            delete this[this.mode.qa + "_col"][prop][key];
        else if (color_value !== undefined)
            this[this.mode.qa + "_col"][prop][key] = color_value;
        this.record_replay(prop, key, this.undoredo_counter);
    }

    remove_value(prop, key, remove_color = false) {
        this.record(prop, key, this.undoredo_counter);
        delete this[this.mode.qa][prop][key];
        if (remove_color)
            delete this[this.mode.qa + "_col"][prop][key];
        this.record_replay(prop, key, this.undoredo_counter);
    }

    set_surface(key, value, cc) {
        // Handle arrays of values for multicolor, treating empty arrays as a removal and
        // single element arrays into a single number for compatibility with the old single-color system
        if (Array.isArray(value)) {
            if (value.length === 1) {
                cc = (cc && cc[0] !== undefined) ? cc[0] : null;
                this.set_value("surface", key, value[0], cc);
            } else if (value.length === 0)
                this.remove_surface(key);
            else {
                // Save space by removing custom color arrays with no entries
                if (cc && cc.every(x => x === null || x === undefined))
                    cc = null;
                this.set_value("surface", key, value, cc);
            }
        } else
            this.set_value("surface", key, value, cc);
    }

    remove_surface(key) {
        this.remove_value("surface", key, true);
    }

    /////////////////////////////
    // Cut/copy/paste
    //
    /////////////////////////////

    // caneff: the order that makes a triangle selection's base its top-left cell (the base ignores orientation); the smallest id is not that cell
    tri_point_order(a, b) {
        a = this.point[a].index;
        b = this.point[b].index;
        return a[1] - b[1] || a[0] - b[0];
    }

    copy_handler(ev) {
        // Skip handling copy if a target is selected (eg a textbox)
        if (ev.target.id !== "" && ['INPUT', 'TEXTAREA'].includes(ev.target.tagName))
            return false;

        // caneff: selected page text is what a copy means, even with cells selected
        if (getSelection().toString() !== "")
            return false;

        if (!this.selection.length)
            return false;

        let puzzle = this[this.mode.qa];
        let puzzle_col = this[this.mode.qa + '_col'];

        // Sort the selection both to get the minimum element and so the plain-text clipboard
        // values are in a sane order. Also create a specialized function for this grid type
        // to convert an absolute point index into coordinates relative to the minimum.

        let base_x, base_y, rel_coords;

        // Triangular grid
        if (this.gridtype === "tri") {
            // caneff: sort by row and column so selection[0] is the base
            this.selection.sort((a, b) => this.tri_point_order(a, b));
            let base_point = this.point[this.selection[0]];
            [base_x, base_y] = base_point.index;

            rel_coords = (p) => {
                let [x, y, t] = this.point[p].index;
                // Compensate for every other row being offset, also store if this triangle
                // is pointing up or down
                let offset = (y - base_y) & y & 1;
                return {x: x - base_x + offset, y: y - base_y, t: t};
            }
        }
        // Hexagonal grid
        else if (this.gridtype === "hex") {
            this.selection.sort((a, b) => a - b); // caneff: a boolean comparator never sorts
            let base_point = this.point[this.selection[0]];
            [base_x, base_y] = base_point.index;

            rel_coords = (p) => {
                let [x, y] = this.point[p].index;
                // Compensate for every other row being offset
                let offset = (y - base_y) & y & 1;
                return {x: x - base_x + offset, y: y - base_y};
            }
        }
        // Square grid
        else if (this.grid_is_square()) {
            this.selection.sort((a, b) => a - b); // caneff: a boolean comparator never sorts
            let base_point = this.point[this.selection[0]];
            [base_x, base_y] = base_point.index;

            rel_coords = (p) => {
                let [x, y] = this.point[p].index;
                return {x: x - base_x, y: y - base_y};
            }
        }
        // Unsupported grid type
        else
            return false;

        var plain_clipboard = "";
        var clipboard = [];

        var seen_lines = {};
        var seen_edges = {};
        var seen_vertices = {};

        for (var k of this.selection) {
            let data = rel_coords(k);

            // Put the text from number fields into the plain clipboard. For this, we use data
            // from both the problem and solution modes
            let n_a = this.pu_a['number'][k];
            let n_q = this.pu_q['number'][k];
            if (n_a && n_a[0] !== "")
                plain_clipboard += n_a[0];
            else if (n_q && n_q[0] !== "")
                plain_clipboard += n_q[0];
                // Put an "S" in the clipboard for shaded cells without numbers (commonly
            // used in LMD solution codes)
            else if ([1, 8, 3, 4].includes(puzzle['surface'][k]))
                plain_clipboard += 'S';

            // Copy all supported properties into the full clipboard
            for (let prop of COPY_PROPS) {
                if (prop === "line") {
                    let lines = [];
                    // For lines, look at any lines from this cell to adjacent cells
                    for (var adj of [...this.point[k].adjacent, ...this.point[k].adjacent_dia]) {
                        let key = this.line_key(k, adj);
                        if (!seen_lines[key] && puzzle[prop][key]) {
                            lines.push([rel_coords(adj), puzzle[prop][key], puzzle_col[prop][key]]);
                            seen_lines[key] = true;
                        }
                    }
                    if (lines.length > 0)
                        data[prop] = lines;
                } else if (prop === "lineE") {
                    let edges = [];
                    // For edges, look only at this cell's edges, and number them with the indices
                    // of the "surround" array
                    for (let i in this.point[k].surround) {
                        let adj = this.point[k].surround[i];
                        let j = 0;
                        for (let j in this.point[k].surround) {
                            if (j <= i)
                                continue;
                            let adj2 = this.point[k].surround[j];
                            let key = this.line_key(adj, adj2);
                            if (!seen_edges[key] && puzzle[prop][key]) {
                                edges.push([
                                    [i, j], puzzle[prop][key], puzzle_col[prop][key]
                                ]);
                                seen_edges[key] = true;
                            }
                        }
                    }
                    if (edges.length > 0)
                        data[prop] = edges;
                } else if (puzzle[prop][k] !== undefined)
                    data[prop] = puzzle[prop][k];
            }

            // Also copy corner/side/vertex marks
            if (this.grid_is_square()) {
                var corner_cursor = 4 * (k + this.nx0 * this.ny0);
                var side_cursor = 4 * (k + 2 * this.nx0 * this.ny0);
                for (var i = 0; i < 4; i++) {
                    if (puzzle['numberS'][corner_cursor + i] !== undefined)
                        data['corner' + i] = puzzle['numberS'][corner_cursor + i];
                    if (puzzle['numberS'][side_cursor + i] !== undefined)
                        data['side' + i] = puzzle['numberS'][side_cursor + i];
                    let v = this.point[k].surround[i];
                    if (v !== undefined && !seen_vertices[v] && puzzle['number'][v]) {
                        data['vertex' + i] = puzzle['number'][v];
                        seen_vertices[v] = true;
                    }
                }
            }

            clipboard.push(data);
        }

        clipboard = {
            gridtype: this.gridtype,
            items: clipboard,
        };

        ev.clipboardData.setData("text/plain", plain_clipboard);
        ev.clipboardData.setData("application/penpa-data", JSON.stringify(clipboard));
        ev.preventDefault();

        return true;
    }

    cut_handler(ev) {
        // Run the copy handler and exit if necessary (other input focused, no selection, etc)
        if (!this.copy_handler(ev))
            return false;

        let puzzle = this[this.mode.qa];

        this.undoredo_counter++;

        // Delete all copied attributes
        for (var k of this.selection) {
            for (let prop of COPY_PROPS)
                if (puzzle[prop][k] !== undefined)
                    this.remove_value(prop, k);

            // Delete lines from this cell
            for (var adj of [...this.point[k].adjacent, ...this.point[k].adjacent_dia]) {
                let key = this.line_key(k, adj);
                if (puzzle['line'][key] !== undefined)
                    this.remove_value('line', key);
            }
            // Delete edges around this cell
            let edges = [];
            for (let i in this.point[k].surround) {
                let adj = this.point[k].surround[i];
                let j = 0;
                for (let j in this.point[k].surround) {
                    if (j <= i)
                        continue;
                    let adj2 = this.point[k].surround[j];
                    let key = this.line_key(adj, adj2);
                    if (puzzle['lineE'][key] !== undefined)
                        this.remove_value('lineE', key);
                }
            }

            // Delete corner/side marks
            if (this.grid_is_square()) {
                var corner_cursor = 4 * (k + this.nx0 * this.ny0);
                var side_cursor = 4 * (k + 2 * this.nx0 * this.ny0);
                for (var i = 0; i < 4; i++) {
                    if (puzzle['numberS'][corner_cursor + i] !== undefined)
                        this.remove_value('numberS', corner_cursor + i);
                    if (puzzle['numberS'][side_cursor + i] !== undefined)
                        this.remove_value('numberS', side_cursor + i);
                    let v = this.point[k].surround[i];
                    if (puzzle['number'][v] !== undefined)
                        this.remove_value('number', v);
                }
            }
        }

        this.selection = [];

        this.redraw();
    }

    paste_handler(ev) {
        // Skip handling paste if a target is selected (eg a textbox)
        if (ev.target.id !== "")
            return false;

        if (this.selection.length === 0)
            return false;

        // Pull data from the clipboard
        // TODO: perhaps handle text sanely from other sources?
        let clipboard_data = ev.clipboardData.getData("application/penpa-data");
        if (clipboard_data === "")
            return;
        clipboard_data = JSON.parse(clipboard_data);
        // Sanity check that the grid type the data was copied from matches up
        if (clipboard_data.gridtype !== this.gridtype)
            return;

        // caneff: the base is the same cell copy used, which on a triangle grid is not the smallest id
        let base_key = this.gridtype === "tri" ?
            [...this.selection].sort((a, b) => this.tri_point_order(a, b))[0] : Math.min(...this.selection);
        let [base_x, base_y] = this.point[base_key].index;

        // Create an indexing function for this specific grid type, to convert relative (x, y)
        // coordinates into an absolute point index
        let index = null;
        if (this.gridtype === "tri")
            // Compensate both for every other row being offset, and for there being two sets of
            // indices, one for each of upward- and downward-pointing triangles
            index = (x, y, data) => ((this.n0 ** 2 * (2 - data.t)) +
                (this.n0 * y + x - ((y - base_y) & y & 1)));
        else if (this.gridtype === "hex")
            // Compensate for every other row being offset
            index = (x, y) => (this.nx * 3 + 1) * y + x - ((y - base_y) & y & 1);
        else if (this.grid_is_square())
            index = (x, y) => this.nx0 * y + x;

        this.undoredo_counter++;

        // Insert all data items into the grid relative to the base cell
        for (var data of clipboard_data.items) {
            let {x, y} = data;

            x += base_x;
            y += base_y;

            // Check for this cell being out of bounds in this particular grid type
            if (this.gridtype === "tri") {
                if (x < 2 || x >= this.n0 - 2 || y < 2 || y >= this.n0 - 2)
                    continue;
            } else if (this.gridtype === "hex") {
                let n0 = this.nx * 3 + 1;
                if (x < 1 || x >= n0 - 1 || y < 1 || y >= n0 - 1)
                    continue;
            } else if (this.grid_is_square()) {
                if (x < 2 || x >= this.nx0 - 2 || y < 2 || y >= this.ny0 - 2)
                    continue;
            }

            let k = index(x, y, data);
            if (!this.point[k].use)
                continue

            for (let prop of COPY_PROPS) {
                if (data[prop] === undefined)
                    continue;

                if (prop === "line") {
                    for (var [adj, line_data, color] of data[prop]) {
                        let x2 = adj.x + base_x,
                            y2 = adj.y + base_y;
                        let key = this.line_key(k, index(x2, y2, adj));

                        this.set_value(prop, key, line_data, color);
                    }
                } else if (prop === "lineE") {
                    for (var [
                        [i, j], edge_data, color
                    ] of data[prop]) {
                        let c1 = this.point[k].surround[i];
                        let c2 = this.point[k].surround[j];
                        let key = this.line_key(c1, c2);

                        this.set_value(prop, key, edge_data, color);
                    }
                } else
                    this.set_value(prop, k, data[prop]);
            }

            // Also copy corner/side marks
            var corner_cursor = 4 * (k + this.nx0 * this.ny0);
            var side_cursor = 4 * (k + 2 * this.nx0 * this.ny0);
            for (var i = 0; i < 4; i++) {
                if (data['corner' + i] !== undefined)
                    this.set_value('numberS', corner_cursor + i, data['corner' + i]);
                if (data['side' + i] !== undefined)
                    this.set_value('numberS', side_cursor + i, data['side' + i]);
                if (data['vertex' + i] !== undefined)
                    this.set_value('number', this.point[k].surround[i], data['vertex' + i]);
            }
        }
        this.redraw();

        ev.preventDefault();
    }


    /////////////////////////////
    // Key Event
    //
    /////////////////////////////

    key_number(key, force_no_shortcut = false) {
        var number;
        var con, conA;
        var arrow, mode;
        var str_num = "1234567890";
        let edit_mode = this.mode[this.mode.qa].edit_mode;
        let submode = this.mode[this.mode.qa][edit_mode];
        let orientation = submode[2] && submode[2] !== 'R' ? [submode[2]] : [];

        // If ZXCV is disabled
        if (!this.shortcuts_enabled || force_no_shortcut) {
            var str_all = "1234567890qwertyuiopasdfghjklzxcvbnmQWERTYUIOPASDFGHJKLZXCVBNM";
        } else {
            var str_all = "1234567890qwertyuiopasdfghjklbnmQWERTYUIOPASDFGHJKLZXCVBNM";
        }
        var str_num_no0 = "123456789";
        // var str_replace = ["+-=*", "＋－＝＊"];
        // if (str_replace[0].indexOf(key) != -1) { key = str_replace[1][str_replace[0].indexOf(key)]; }
        if (edit_mode === "number") {
            // caneff: every single-cell edit starts a new undo group, because group 0 lets the next group reuse an id still on the undo stack
            this.undoredo_counter = this.undoredo_counter + 1;
            let cells = null;
            if (this.number_multi_enabled())
                cells = this.selection;
            else {
                if (submode[0] === "3" || submode[0] === "9") {
                    cells = [this.cursolS];
                } else {
                    cells = [this.cursol];
                }
            }
            for (var k of cells) {
                switch (submode[0]) {
                    case "1":
                        // If there are corner or sides present then get rid of them
                        // Only in Answer mode
                        if (this.mode.qa === "pu_a") {
                            var corner_cursor = 4 * (k + this.nx0 * this.ny0);
                            var side_cursor = 4 * (k + 2 * this.nx0 * this.ny0);

                            for (var j = 0; j < 4; j++)
                                if (this[this.mode.qa].numberS[corner_cursor + j])
                                    this.remove_value("numberS", corner_cursor + j);

                            for (var j = 0; j < 4; j++)
                                if (this[this.mode.qa].numberS[side_cursor + j])
                                    this.remove_value("numberS", side_cursor + j);
                        }

                        if (str_num.indexOf(key) != -1 && this[this.mode.qa].number[k]) {
                            con = parseInt(this[this.mode.qa].number[k][0], 10); // Convert to number
                            if (con >= 1 && con <= 9 && this[this.mode.qa].number[k][2] != "7") { // If already 1-9 exist, go to 2nd digit
                                number = con.toString() + key;
                            } else {
                                // It enters here when the cell already contains 2 digits.
                                number = key;
                            }
                        } else {
                            // It enters for first entry in a cell and then for alphabets or special characters i.e. non numbers
                            number = key;
                        }

                        this.set_value("number", k, [number, submode[1], submode[0], ...orientation]);
                        break;
                    case "2": // Arrow
                        if (this[this.mode.qa].number[k] && this[this.mode.qa].number[k][2] != "7") {
                            con = this[this.mode.qa].number[k][0];
                        } else {
                            con = "";
                        }
                        if (con.slice(-2, -1) === "_") {
                            conA = parseInt(con.slice(0, -2), 10);
                            arrow = con.slice(-2);
                        } else {
                            conA = parseInt(con, 10);
                            arrow = "";
                        }
                        if (str_num.indexOf(key) != -1) {
                            if (conA >= 1 && conA <= 9) { // If 1 to 9 got to the second digit
                                number = conA.toString() + key;
                            } else {
                                number = key;
                            }
                        } else {
                            number = key;
                        }
                        this.set_value("number", k, [number + arrow, submode[1], submode[0], ...orientation]);
                        break;
                    case "3": // 1/4, corner
                    case "9": // Sides
                        if (this[this.mode.qa].numberS[k]) {
                            con = this[this.mode.qa].numberS[k][0];
                        } else {
                            con = "";
                        }
                        number = con + key;
                        this.set_value("numberS", k, [number, submode[1], ...orientation]);
                        break;
                    case "4": //tapa
                        if (key === ".") {
                            key = " ";
                        }
                        if (this[this.mode.qa].number[k]) {
                            con = this[this.mode.qa].number[k][0];
                            mode = this[this.mode.qa].number[k][2];
                        } else {
                            con = "";
                            mode = "";
                        }
                        let con_expand = [...con];
                        if (mode != 2 && mode != 7) { // If not arrow mode
                            if (con_expand.length >= 0 && con_expand.length <= 3) { // Max 4 values
                                number = con + key;
                            } else {
                                number = con; // Don't update if more than 4 values
                            }
                        } else { // Overwrite if arrow
                            number = key;
                        }
                        this.set_value("number", k, [number, submode[1], submode[0], ...orientation]);
                        break;
                    case "5": // Small
                    case "6": // Medium
                    case "10": //big
                    case "8": // Long
                        if (this[this.mode.qa].number[k] && this[this.mode.qa].number[k][2] != "2" && this[this.mode.qa].number[k][2] != "7") {
                            con = this[this.mode.qa].number[k][0];
                        } else {
                            con = "";
                        }
                        // Length limit of 10 except for Long submode which has 1000
                        const limit = (submode[0] === "8") ? 1000 : 10;
                        if (con.length < limit) {
                            number = con + key;
                            this.set_value("number", k, [number, submode[1], submode[0], ...orientation]);
                        }
                        break;
                    case "7": // Candidates
                        // This does not use set_value function.
                        // For some reason, calling set_value, first sets the new number and then records, messing with the undo
                        if (str_num_no0.indexOf(key) != -1) {
                            let prop = "number";
                            this.record(prop, k, this.undoredo_counter);
                            if (this[this.mode.qa].number[k] && this[this.mode.qa].number[k][2] === "7") {
                                con = this[this.mode.qa].number[k][0];
                            } else {
                                con = "";
                            }
                            number = this.onofftext(9, key, con);
                            let value = [number, submode[1], submode[0], ...orientation];
                            this[this.mode.qa][prop][k] = value;
                            this.record_replay(prop, k, this.undoredo_counter);
                        }
                        break;
                    case "11": // Killer Sum
                        var corner_cursor = 4 * (k + this.nx0 * this.ny0);
                        if (this[this.mode.qa].numberS[corner_cursor]) {
                            con = " " + this[this.mode.qa].numberS[corner_cursor][0];
                        } else {
                            con = "";
                        }
                        number = con + key;
                        this.set_value("numberS", corner_cursor, [number, submode[1], ...orientation]);
                        break;
                }
            }
        } else if (edit_mode === "symbol") {
            if (str_num.indexOf(key) != -1) {
                const symbolname = this.mode[this.mode.qa].symbol[0];
                if (this[this.mode.qa].symbol[this.cursol]) {
                    if (this[this.mode.qa].symbol[this.cursol][0] === parseInt(key, 10) && this[this.mode.qa].symbol[this.cursol][1] === symbolname) {
                        this.key_space(); // Delete if the contents are the same
                        return;
                    } else {
                        con = this[this.mode.qa].symbol[this.cursol][0];
                    }
                } else {
                    con = "";
                }

                if (this.onoff_symbolmode_list[symbolname]) { // List in ON-OFF mode
                    number = this.onofftext(this.onoff_symbolmode_list[symbolname], key, con);
                } else {
                    number = parseInt(key, 10);
                }
                this.record("symbol", this.cursol);
                this[this.mode.qa].symbol[this.cursol] = [number, symbolname, submode[1]];
                if (this.custom_colors_on) {
                    let cc = this.get_customcolor();
                    if (!cc || tinycolor.equals(cc, CustomColor.default_symbol_color(symbolname))) {
                        delete this[this.mode.qa + "_col"].symbol[this.cursol];
                    } else {
                        this[this.mode.qa + "_col"].symbol[this.cursol] = cc;
                    }
                }
                this.record_replay("symbol", this.cursol);
            }
        } else if (edit_mode === "sudoku") {
            switch (submode[0]) {
                case "1": // Normal mode
                    if (this.selection.length > 0 && str_all.indexOf(key) != -1) {
                        // caneff: every single-cell edit starts a new undo group, because group 0 lets the next group reuse an id still on the undo stack
                        this.undoredo_counter = this.undoredo_counter + 1;
                        for (var k of this.selection) {
                            if (((this.mode.qa === "pu_a") &&
                                this["pu_q"].number[k] &&
                                this["pu_q"].number[k][2] === "1" &&
                                pu.only_alphanumeric(parseInt(this["pu_q"].number[k][0])))) { // if single digit is present, dont modify that cell
                                var single_digit = true;
                            } else if ((this.mode.qa === "pu_a") && this["pu_q"].number[k] && this["pu_q"].number[k][2] === "7") {
                                // This is for single digit obtained from candidate submode
                                var sum = 0;
                                for (var j = 0; j < 10; j++) {
                                    if (this["pu_q"].number[k][0][j] === 1) {
                                        sum += 1;
                                    }
                                }
                                if (sum === 1) {
                                    var single_digit = true;
                                } else {
                                    var single_digit = false;
                                }
                            } else {
                                var single_digit = false;
                            }
                            if (!single_digit) {
                                // If there are corner or sides present then get rid of them
                                // Only in Answer mode
                                if (this.mode.qa === "pu_a") {
                                    var corner_cursor = 4 * (k + this.nx0 * this.ny0);
                                    var side_cursor = 4 * (k + 2 * this.nx0 * this.ny0);
                                    var edge_cursor = this.get_neighbors(k, 'edges');

                                    for (var j = 0; j < 4; j++) {
                                        if (this[this.mode.qa].numberS[corner_cursor + j]) {
                                            this.record("numberS", corner_cursor + j, this.undoredo_counter);
                                            delete this[this.mode.qa].numberS[corner_cursor + j];
                                            this.record_replay("numberS", corner_cursor + j, this.undoredo_counter);
                                        }
                                    }

                                    for (var j = 0; j < 4; j++) {
                                        if (this[this.mode.qa].numberS[side_cursor + j]) {
                                            this.record("numberS", side_cursor + j, this.undoredo_counter);
                                            delete this[this.mode.qa].numberS[side_cursor + j];
                                            this.record_replay("numberS", side_cursor + j, this.undoredo_counter);
                                        }
                                    }

                                    // Edge marking clean up, but not working correctly
                                    // in 10x10 square grid, rows 5 and 6 not working, columns 4 and 5 not working
                                    // commenting for now, need to revisit later and hence not deleting this section
                                    // if (this.grid_is_square()) {
                                    //     // not reliable, every access, the order is changing and hence sorting
                                    //     var adjacent_cursor = this.get_neighbors(k, 'adjacent').sort();

                                    //     // Edge cursor order = [top edge, bottom edge, left edge, right edge]
                                    //     // adjacent_cursor order = [top cell, left cell, right cell, bottom cell]
                                    //     // Match the edge_cursor and adjacent_cursor order
                                    //     adjacent_cursor.splice(1, 0, adjacent_cursor.pop());

                                    //     if (adjacent_cursor.length == 4) {
                                    //         for (var j = 0; j < 4; j++) {
                                    //             let filled = false;
                                    //             if (this.point[adjacent_cursor[j]].use == 1 &&
                                    //                 this[this.mode.qa].number[adjacent_cursor[j]]) {
                                    //                 filled = true;
                                    //             } else if (this.point[adjacent_cursor[j]].use != 1) {
                                    //                 filled = true;
                                    //             }
                                    //             if (filled && this[this.mode.qa].number[edge_cursor[j]]) {
                                    //                 this.record("number", edge_cursor[j], this.undoredo_counter);
                                    //                 delete this[this.mode.qa].number[edge_cursor[j]];
                                    //                 this.record_replay("number", edge_cursor[j], this.undoredo_counter);
                                    //             }
                                    //         }
                                    //     }
                                    // } else {
                                    //     for (var j = 0; j < 4; j++) {
                                    //         if (this[this.mode.qa].number[edge_cursor[j]]) {
                                    //             this.record("number", edge_cursor[j], this.undoredo_counter);
                                    //             delete this[this.mode.qa].number[edge_cursor[j]];
                                    //             this.record_replay("number", edge_cursor[j], this.undoredo_counter);
                                    //         }
                                    //     }
                                    // }
                                }

                                this.record("number", k, this.undoredo_counter);
                                if (this[this.mode.qa].number[k] && this[this.mode.qa].number[k][2] === 1 && this[this.mode.qa].number[k][0] === key) {
                                    delete this[this.mode.qa].number[k];
                                } else {
                                    this[this.mode.qa].number[k] = [key, submode[1], "1"]; // Normal submode is 1
                                }
                                this.record_replay("number", k, this.undoredo_counter);
                            }
                        }
                    }
                    break;
                case "2": // Corner mode
                    if (this.grid_is_square()) {
                        if (this.selection.length > 0 && str_all.indexOf(key) != -1) {

                            // caneff: every single-cell edit starts a new undo group, because group 0 lets the next group reuse an id still on the undo stack
                            this.undoredo_counter = this.undoredo_counter + 1;

                            // if the selected cell is on the edge then do not proceed
                            if (this.selection.length === 1 && parseInt(this.selection[0] / (this.nx0 * this.ny0)) > 0) {
                                break;
                            }
                            var j_start = 0;
                            var length_limit = 8;

                            // caneff (#140): marks always start top-left and a cell holds 8 (Chris's ruling, 2026-11-16), so the upstream
                            // case that started at slot 1 and held 6 when the puzzle had a small given number is gone.

                            // First step: go through all cells in the selection that don't have a main single digit, and
                            // collect the digits that are in the corner of each
                            let cells = [];
                            for (var k of this.selection) {
                                if ((this["pu_q"].number[k] && this["pu_q"].number[k][2] === "1" &&
                                        pu.only_alphanumeric(parseInt(this["pu_q"].number[k][0])) &&
                                        this.selection.length > 1) ||
                                    this["pu_a"].number[k] && this["pu_a"].number[k][2] === "1") { // if single digit is present, dont modify that cell
                                    continue;
                                } else if (this["pu_q"].number[k] && this["pu_q"].number[k][2] === "7" && this.selection.length > 1) {
                                    // This is for single digit obtained from candidate submode in Problem
                                    var sum = 0;
                                    for (var j = 0; j < 10; j++) {
                                        if (this["pu_q"].number[k][0][j] === 1) {
                                            sum += 1;
                                        }
                                    }
                                    if (sum === 1)
                                        continue;
                                } else if (this["pu_a"].number[k] && this["pu_a"].number[k][2] === "7") {
                                    // This is for digits obtained from candidate submode in Solution
                                    var sum = 0;
                                    for (var j = 0; j < 10; j++) {
                                        if (this["pu_a"].number[k][0][j] === 1) {
                                            sum += 1;
                                        }
                                    }
                                    if (sum === 1)
                                        continue;
                                }

                                // Collect all digits on the corners/sides of this cell
                                con = "";
                                var corner_cursor = 4 * (k + this.nx0 * this.ny0);
                                var side_cursor = 4 * (k + 2 * this.nx0 * this.ny0);

                                // Read all the existing digits from the corner and sides
                                for (var j = j_start; j < 4; j++) {
                                    if (this[this.mode.qa].numberS[corner_cursor + j]) {
                                        con += this[this.mode.qa].numberS[corner_cursor + j][0];
                                    }
                                }
                                for (var j = j_start; j < 4; j++) {
                                    if (this[this.mode.qa].numberS[side_cursor + j]) {
                                        con += this[this.mode.qa].numberS[side_cursor + j][0];
                                    }
                                }
                                // caneff (#142): a gap before a mark means an old save started at slot 1; such a cell is repacked below
                                var gapped = false;
                                var seen_empty = false;
                                for (var j = 0; j < 8; j++) {
                                    var slot_mark = this[this.mode.qa].numberS[(j < 4 ? corner_cursor : side_cursor) + (j % 4)];
                                    if (!slot_mark) {
                                        seen_empty = true;
                                    } else if (seen_empty) {
                                        gapped = true;
                                    }
                                }
                                cells.push([k, con, gapped]);
                            }

                            // Second step: check if the new digit is present in all the cells. If so, we remove the digit, otherwise
                            // we add it to all the cells that don't have it yet
                            let remove = cells.every(([k, con]) => con && con.indexOf(key) !== -1);

                            // Third step: actually add or remove the new digit
                            for (var [k, con, gapped] of cells) {
                                number = "";

                                var corner_cursor = 4 * (k + this.nx0 * this.ny0);
                                var side_cursor = 4 * (k + 2 * this.nx0 * this.ny0);
                                if (gapped) {
                                    // caneff (#142): write the cell's marks back in order from top-left, touching only the slots that change
                                    if (remove) {
                                        con = con.replace(key, '');
                                    } else if (con.indexOf(key) === -1 && con.length < length_limit) {
                                        con += key;
                                    }
                                    for (var j = 0; j < 8; j++) {
                                        var slot = (j < 4 ? corner_cursor : side_cursor) + (j % 4);
                                        var have = this[this.mode.qa].numberS[slot];
                                        if (j < con.length) {
                                            if (!have || have[0] !== con[j]) {
                                                this.set_value("numberS", slot, [con[j], submode[1]]);
                                            }
                                        } else if (have) {
                                            this.remove_value("numberS", slot);
                                        }
                                    }
                                    continue;
                                }
                                if (remove) { // if digit already exists
                                    con = con.replace(key, '');

                                    // remove the last digit from old location
                                    if ((con.length + 1) < (5 - j_start)) {
                                        this.remove_value("numberS", corner_cursor + con.length + j_start);
                                    } else {
                                        this.remove_value("numberS", side_cursor + con.length - 4 + 2 * j_start);
                                    }
                                    if (con) {
                                        if (con.length < (5 - j_start)) {
                                            for (var j = j_start; j < (con.length + j_start); j++) {
                                                this.set_value("numberS", corner_cursor + j, [con[j - j_start], submode[1]]);
                                            }
                                        } else {
                                            for (var j = j_start; j < 4; j++) {
                                                this.set_value("numberS", corner_cursor + j, [con[j - j_start], submode[1]]);
                                            }
                                            for (var j = 4 + j_start; j < (con.length + 2 * j_start); j++) {
                                                this.set_value("numberS", side_cursor + j - 4, [con[j - 2 * j_start], submode[1]]);
                                            }
                                        }
                                    }
                                } else if (con.indexOf(key) === -1 && con.length < length_limit) { // If digit doesnt exist in the cell
                                    con += key;
                                    if (con.length < (5 - j_start)) {
                                        this.set_value("numberS", corner_cursor + con.length - 1 + j_start, [key, submode[1]]);
                                    } else {
                                        this.set_value("numberS", side_cursor + con.length - 5 + 2 * j_start, [key, submode[1]]);
                                    }
                                }
                            }
                        }
                    }
                    break;
                case "3": // Centre mode
                    if (this.selection.length > 0 && str_all.indexOf(key) != -1) {
                        // caneff: every single-cell edit starts a new undo group, because group 0 lets the next group reuse an id still on the undo stack
                        this.undoredo_counter = this.undoredo_counter + 1;
                        // First step: go through all cells in the selection that don't have a main single digit, and
                        // collect the digits that are in the center of each
                        let cells = [];
                        for (var k of this.selection) {
                            con = "";
                            // if single digit is present, dont modify that cell
                            if (this["pu_q"].number[k] && this["pu_q"].number[k][2] === "1" &&
                                pu.only_alphanumeric(parseInt(this["pu_q"].number[k][0])))
                                continue;
                            if (this["pu_a"].number[k] && this["pu_a"].number[k][2] === "1")
                                continue;

                            if (this["pu_q"].number[k] && this["pu_q"].number[k][2] === "7") {
                                // This is for single digit obtained from candidate submode
                                var sum = 0;
                                for (var j = 0; j < 10; j++) {
                                    if (this["pu_q"].number[k][0][j] === 1) {
                                        sum += 1;
                                        con += (j + 1).toString();
                                    }
                                }
                                // Single candidate: skip
                                if (sum === 1)
                                    continue;
                            } else if (this["pu_a"].number[k] && this["pu_a"].number[k][2] === "7") {
                                // This is for digits obtained from candidate submode
                                var sum = 0;
                                for (var j = 0; j < 10; j++) {
                                    if (this["pu_a"].number[k][0][j] === 1) {
                                        sum += 1;
                                        con += (j + 1).toString();
                                    }
                                }
                                // Single candidate: skip
                                if (sum === 1)
                                    continue;
                            } else {
                                if (this["pu_q"].number[k])
                                    con = this["pu_q"].number[k][0];
                                else if (this["pu_a"].number[k])
                                    con = this["pu_a"].number[k][0];
                            }

                            cells.push([k, con]);
                        }

                        // Second step: check if the new digit is present in all the cells. If so, we remove the digit, otherwise
                        // we add it to all the cells that don't have it yet
                        let remove = cells.every(([k, con]) => con && con.indexOf(key) !== -1);

                        // Third step: actually add or remove the new digit
                        for (var [k, con] of cells) {
                            number = "";

                            // Check if we're removing, or if not, if the digit isn't already there
                            if (remove)
                                number = con.split("").filter(c => c !== key);
                            else if (con.indexOf(key) === -1)
                                number = (con + key).split("");
                            else
                                continue;

                            number = number.sort().join("");

                            // if number empty then delete the entry
                            if (number !== "") {
                                // S submode is 5, M submode is 6
                                // dynamic (i.e. upto 5 digits larger size and then smaller size)
                                let size = "6";
                                if ((this.sudoku_centre_size === SUDOKU_CENTRE_AUTO && number.length > 5) ||
                                    this.sudoku_centre_size === SUDOKU_CENTRE_SMALL) { // all small
                                    size = "5";
                                }
                                this.set_value("number", k, [number, submode[1], size]);
                            } else {
                                this.remove_value("number", k);
                            }
                        }
                    }
                    break;
            }
        } else if (edit_mode === "multicolor") {
            key = parseInt(key);
            if (key === 0)
                key = 10;
            if (isNaN(key) || key < 1 || key > 12)
                return;

            this.undoredo_counter++;

            this.mode[this.mode.qa].multicolor[1] = key;

            let cc = this.get_surface_color(key);

            // Read all current colors for selected cells
            let pu = this[this.mode.qa];
            let pu_col = this[this.mode.qa + "_col"];
            let colors = {},
                ccs = {};
            for (var k of this.selection) {
                if (Array.isArray(pu.surface[k])) {
                    colors[k] = pu.surface[k];
                    ccs[k] = pu_col.surface[k];
                } else if (pu.surface[k]) {
                    colors[k] = [pu.surface[k]];
                    ccs[k] = [pu_col.surface[k]];
                } else {
                    colors[k] = [];
                    ccs[k] = [];
                }
            }

            // First check if all selected cells have the given color
            let remove = true;
            for (var k of this.selection) {
                if (!colors[k].includes(key)) {
                    remove = false;
                    break;
                }
            }

            // Add or remove, and write the new value to either surface or multicolor
            for (var k of this.selection) {
                if (!ccs[k])
                    ccs[k] = [];
                // Transform list of surface numbers/custom colors into lists of [number, color]
                // pairs for easier handling
                let c = colors[k].map((a, i) => [a, ccs[k][i]]);

                // Add or remove the given color
                c = c.filter(x => x[0] != key);
                if (!remove)
                    c.push([key, cc]);
                c.sort((a, b) => a[0] >= b[0]);

                let a = c.map(ab => ab[0]);
                let b = c.map(ab => ab[1]);
                this.set_surface(k, a, b);
            }
        }
        this.redraw();
    }

    onofftext(n, key, data) {
        if (data.length != n) {
            data = [];
            for (var i = 0; i < n; i++) {
                data[i] = 0;
            }
        }
        var q = "1234567890".slice(0, n);
        if (q.indexOf(key) != -1) {
            var con = parseInt(key, 10);
            if (data[con - 1] === 1) {
                data[con - 1] = 0;
            } else {
                data[con - 1] = 1;
            }
        }
        return data;
    }

    check_neighbors(k) {
        var corner_cursor = 4 * (k + this.nx0 * this.ny0);
        var side_cursor = 4 * (k + 2 * this.nx0 * this.ny0);
        var edge_cursor = this.get_neighbors(k, 'edges');
        let clean_flag = false;

        // if even one element exist to be cleaned then return true
        for (var j = 0; j < 4; j++) {
            if (this[this.mode.qa].numberS[corner_cursor + j]) {
                clean_flag = true;
                return clean_flag;
            }
        }

        for (var j = 0; j < 4; j++) {
            if (this[this.mode.qa].numberS[side_cursor + j]) {
                clean_flag = true;
                return clean_flag;
            }
        }

        for (var j = 0; j < 4; j++) {
            if (this[this.mode.qa].number[edge_cursor[j]]) {
                clean_flag = true;
                return clean_flag;
            }
        }

        // if no element exist then it will reach here
        return clean_flag;
    }

    key_space(keypressed = 0, shift_key = false, ctrl_key = false) {
        if (this.mode[this.mode.qa].edit_mode === "number") {
            let submode = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0];
            if (this.selection.length > 0) {
                // caneff: every single-cell edit starts a new undo group, because group 0 lets the next group reuse an id still on the undo stack
                this.undoredo_counter = this.undoredo_counter + 1;
                let cells = null;
                if (this.number_multi_enabled())
                    cells = this.selection;
                else {
                    if (submode === "3" || submode === "9") {
                        cells = [this.cursolS];
                    } else {
                        cells = [this.cursol];
                    }
                }
                for (var k of cells) {
                    if (submode === "3" || submode === "9") {
                        this.record("numberS", k, this.undoredo_counter);
                        delete this[this.mode.qa].numberS[k];
                        this.record_replay("numberS", k, this.undoredo_counter);
                    } else {
                        // Remove the corner and side numbers
                        var corner_cursor = 4 * (k + this.nx0 * this.ny0);
                        var side_cursor = 4 * (k + 2 * this.nx0 * this.ny0);

                        for (var j = 0; j < 4; j++) {
                            if (this[this.mode.qa].numberS[corner_cursor + j]) {
                                this.record("numberS", corner_cursor + j, this.undoredo_counter); // caneff: one undo step with the digit (#1010)
                                delete this[this.mode.qa].numberS[corner_cursor + j];
                                this.record_replay("numberS", corner_cursor + j, this.undoredo_counter); // caneff: one undo step with the digit (#1010)
                            }
                        }

                        for (var j = 0; j < 4; j++) {
                            if (this[this.mode.qa].numberS[side_cursor + j]) {
                                this.record("numberS", side_cursor + j, this.undoredo_counter); // caneff: one undo step with the digit (#1010)
                                delete this[this.mode.qa].numberS[side_cursor + j];
                                this.record_replay("numberS", side_cursor + j, this.undoredo_counter); // caneff: one undo step with the digit (#1010)
                            }
                        }
                        this.record("number", k, this.undoredo_counter);
                        delete this[this.mode.qa].number[k];
                        this.record_replay("number", k, this.undoredo_counter);
                    }
                }
            }
        } else if (this.mode[this.mode.qa].edit_mode === "multicolor") {
            this.undoredo_counter++;
            for (var k of this.selection) {
                if (this[this.mode.qa].surface[k])
                    this.remove_value("surface", k);
            }
        } else if (this.mode[this.mode.qa].edit_mode === "symbol") {
            this.record("symbol", this.cursol);
            delete this[this.mode.qa].symbol[this.cursol];
            if (this.custom_colors_on) {
                delete this[this.mode.qa + "_col"].symbol[this.cursol];
            }
            this.record_replay("symbol", this.cursol);
        } else if (this.mode[this.mode.qa].edit_mode === "sudoku") {
            // caneff: every single-cell edit starts a new undo group, because group 0 lets the next group reuse an id still on the undo stack
            this.undoredo_counter = this.undoredo_counter + 1;
            if (keypressed === 46 || keypressed === 8 || this.ondown_key === "touchstart") {
                if (this.selection.length > 0) {
                    if (!ctrl_key && !shift_key) {
                        for (var k of this.selection) {
                            if (this[this.mode.qa].number[k]) {
                                this.record("number", k, this.undoredo_counter);
                                delete this[this.mode.qa].number[k];
                                this.record_replay("number", k, this.undoredo_counter);
                            }

                            var corner_cursor = 4 * (k + this.nx0 * this.ny0);
                            var side_cursor = 4 * (k + 2 * this.nx0 * this.ny0);

                            for (var j = 0; j < 4; j++) {
                                if (this[this.mode.qa].numberS[corner_cursor + j]) {
                                    this.record("numberS", corner_cursor + j, this.undoredo_counter);
                                    delete this[this.mode.qa].numberS[corner_cursor + j];
                                    this.record_replay("numberS", corner_cursor + j, this.undoredo_counter);
                                }
                            }

                            for (var j = 0; j < 4; j++) {
                                if (this[this.mode.qa].numberS[side_cursor + j]) {
                                    this.record("numberS", side_cursor + j, this.undoredo_counter);
                                    delete this[this.mode.qa].numberS[side_cursor + j];
                                    this.record_replay("numberS", side_cursor + j, this.undoredo_counter);
                                }
                            }
                        }
                    } else if (ctrl_key && !shift_key) {
                        if (this.selection.length > 0) {
                            for (var k of this.selection) {
                                if (this[this.mode.qa].number[k] && (this[this.mode.qa].number[k][2] === "5" || this[this.mode.qa].number[k][2] === "6")) {
                                    this.record("number", k, this.undoredo_counter);
                                    delete this[this.mode.qa].number[k];
                                    this.record_replay("number", k, this.undoredo_counter);
                                }
                            }
                        }
                    } else if (shift_key && !ctrl_key) {
                        if (this.selection.length > 0) {
                            for (var k of this.selection) {
                                var corner_cursor = 4 * (k + this.nx0 * this.ny0);
                                var side_cursor = 4 * (k + 2 * this.nx0 * this.ny0);

                                for (var j = 0; j < 4; j++) {
                                    if (this[this.mode.qa].numberS[corner_cursor + j]) {
                                        this.record("numberS", corner_cursor + j, this.undoredo_counter);
                                        delete this[this.mode.qa].numberS[corner_cursor + j];
                                        this.record_replay("numberS", corner_cursor + j, this.undoredo_counter);
                                    }
                                }

                                for (var j = 0; j < 4; j++) {
                                    if (this[this.mode.qa].numberS[side_cursor + j]) {
                                        this.record("numberS", side_cursor + j, this.undoredo_counter);
                                        delete this[this.mode.qa].numberS[side_cursor + j];
                                        this.record_replay("numberS", side_cursor + j, this.undoredo_counter);
                                    }
                                }
                            }
                        }
                    }
                }
            } else {
                if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === "1") {
                    if (this.selection.length > 0) {
                        for (var k of this.selection) {
                            if (this[this.mode.qa].number[k] && this[this.mode.qa].number[k][2] === "1") {
                                this.record("number", k, this.undoredo_counter);
                                delete this[this.mode.qa].number[k];
                                this.record_replay("number", k, this.undoredo_counter);
                            }
                        }
                    }
                } else if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === "3") {
                    if (this.selection.length > 0) {
                        for (var k of this.selection) {
                            if (this[this.mode.qa].number[k] && (this[this.mode.qa].number[k][2] === "5" || this[this.mode.qa].number[k][2] === "6")) {
                                this.record("number", k, this.undoredo_counter);
                                delete this[this.mode.qa].number[k];
                                this.record_replay("number", k, this.undoredo_counter);
                            }
                        }
                    }
                } else {
                    if (this.selection.length > 0) {
                        for (var k of this.selection) {
                            var corner_cursor = 4 * (k + this.nx0 * this.ny0);
                            var side_cursor = 4 * (k + 2 * this.nx0 * this.ny0);

                            for (var j = 0; j < 4; j++) {
                                if (this[this.mode.qa].numberS[corner_cursor + j]) {
                                    this.record("numberS", corner_cursor + j, this.undoredo_counter);
                                    delete this[this.mode.qa].numberS[corner_cursor + j];
                                    this.record_replay("numberS", corner_cursor + j, this.undoredo_counter);
                                }
                            }

                            for (var j = 0; j < 4; j++) {
                                if (this[this.mode.qa].numberS[side_cursor + j]) {
                                    this.record("numberS", side_cursor + j, this.undoredo_counter);
                                    delete this[this.mode.qa].numberS[side_cursor + j];
                                    this.record_replay("numberS", side_cursor + j, this.undoredo_counter);
                                }
                            }
                        }
                    }
                }
            }
        }
        this.redraw();
    }

    key_shiftspace() {
        if (this.mode[this.mode.qa].edit_mode === "number" || this.mode[this.mode.qa].edit_mode === "symbol") {
            if (this.mode[this.mode.qa].edit_mode === "number" && (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === "3" || this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === "9")) {
                this.record("numberS", this.cursolS);
                delete this[this.mode.qa].numberS[this.cursolS];
                this.record_replay("numberS", this.cursolS);
            } else {
                this.record("number", this.cursol);
                delete this[this.mode.qa].number[this.cursol];
                this.record_replay("number", this.cursol);
                this.record("symbol", this.cursol);
                delete this[this.mode.qa].symbol[this.cursol];
                this.record_replay("symbol", this.cursol);
            }
        }
        this.redraw();
    }

    key_backspace() {
        var number;
        if (this.mode[this.mode.qa].edit_mode === "number") {
            let submode = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0];
            if (this.selection.length > 0) {
                // caneff: every single-cell edit starts a new undo group, because group 0 lets the next group reuse an id still on the undo stack
                this.undoredo_counter = this.undoredo_counter + 1;
                let cells = null;
                if (this.number_multi_enabled()) {
                    cells = this.selection;
                } else {
                    if (submode === "3" || submode === "9") {
                        cells = [this.cursolS];
                    } else {
                        cells = [this.cursol];
                    }
                }

                for (var k of cells) {
                    if (submode === "3" || submode === "9") { // 1/4 and side
                        if (this[this.mode.qa].numberS[k]) {
                            this.record("numberS", k, this.undoredo_counter);
                            number = this[this.mode.qa].numberS[k][0].slice(0, -1);
                            if (number) {
                                this[this.mode.qa].numberS[k][0] = number;
                            } else {
                                delete this[this.mode.qa].numberS[k];
                            }
                            this.record_replay("numberS", k, this.undoredo_counter);
                        }
                    } else if (submode === "11") {
                        var corner_cursor = 4 * (k + this.nx0 * this.ny0);
                        if (this[this.mode.qa].numberS[corner_cursor]) {
                            this.record("numberS", corner_cursor, this.undoredo_counter);
                            number = this[this.mode.qa].numberS[corner_cursor][0].slice(1, -1);
                            if (number) {
                                this[this.mode.qa].numberS[corner_cursor][0] = number;
                            } else {
                                delete this[this.mode.qa].numberS[corner_cursor];
                            }
                            this.record_replay("numberS", corner_cursor, this.undoredo_counter);
                        }
                    } else {
                        if (this[this.mode.qa].number[k] && this[this.mode.qa].number[k][2] != 7) {
                            this.record("number", k, this.undoredo_counter);
                            number = this[this.mode.qa].number[k][0];
                            if (number) {
                                if (this[this.mode.qa].number[k][2] === "2") {
                                    if (number.slice(-2, -1) === "_") {
                                        number = number.slice(0, -2).slice(0, -1) + number.slice(-2);
                                    } else {
                                        number = number.slice(0, -1);
                                    }
                                } else {
                                    number = number.slice(0, -1);
                                }
                                if (number ||
                                    this[this.mode.qa].number[k][1] === 6 ||
                                    this[this.mode.qa].number[k][1] === 7 ||
                                    this[this.mode.qa].number[k][1] === 11) {
                                    this[this.mode.qa].number[k][0] = number;
                                } else {
                                    delete this[this.mode.qa].number[k];
                                }
                            } else {
                                // For modes where going down to an empty number doesn't automatically
                                // delete the circle, you can still delete it by hitting backspace again
                                delete this[this.mode.qa].number[k];
                            }
                            this.record_replay("number", k, this.undoredo_counter);
                        }
                    }
                }
            }
        } else if (this.mode[this.mode.qa].edit_mode === "multicolor") {
            this.undoredo_counter++;
            for (var k of this.selection) {
                if (this[this.mode.qa].surface[k])
                    this.remove_value("surface", k);
            }
        }
        this.redraw();
    }

    /////////////////////////////
    // Mouse Event
    //
    /////////////////////////////
    recalculate_num(x, y, num) {
        return num;
    }

    handle_rect_mousedown(e, ctrl, num, obj) {
        this.rect_surface_draw = false;

        let edit_mode = this.mode[this.mode.qa].edit_mode;

        const modes = ['sudoku', 'number', 'surface', 'multicolor'];

        // Check if this is the start of an alt-drag rectangular selection event
        if (isAltKeyHeld(e) && this.grid_is_square() && modes.includes(edit_mode)) {
            if (!isShiftKeyHeld(e))
                this.selection = [];

            // Remember the first cell clicked for rectangular selection, as well as the
            // old selection so we can easily combine them
            this.rect_select_base = obj.index;
            this.old_selection = this.selection;

            if (edit_mode === "surface") {
                this.rect_surface_draw = true;
                this.rect_surface_secondary = (this.mouse_mode === "down_right");

                // Check here if the start cell already has the given color (primary or secondary).
                // If so, we remove the selected cells instead.
                let color = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][1];
                if (this.rect_surface_secondary)
                    color = this.secondcolor;
                this.surface_remove = false;
                if (this[this.mode.qa].surface[num] && this[this.mode.qa].surface[num] === color)
                    this.surface_remove = true;
            }
        } else {
            this.rect_select_base = null;
            this.old_selection = [];
        }
    }

    mouseevent(x, y, num, ctrl_key = false, e = null, obj = null) {
        if (!pu.replay) {
            num = this.recalculate_num(x, y, num); //for uniform tiling
            let edit_mode = this.mode[this.mode.qa].edit_mode;
            let submode = this.mode[this.mode.qa][edit_mode][0];

            // Map shift/ctrl-click to right click in certain modes for convenience
            if (ctrl_key && this.mouse_mode === "down_left" &&
                (edit_mode === "surface" || edit_mode === "combi")) {
                this.mouse_mode = "down_right";
                this.mouse_click = 2;
                this.mouse_click_last = 2;
            }

            // Make sure to start a new undo step for places that use set_value()/remove_value()
            if (this.mouse_mode === "down_left" || this.mouse_mode === "down_right")
                this.undoredo_counter++;

            // Deal with starting a rectangular selection
            if (e !== null && (this.mouse_mode === "down_left" || this.mouse_mode === "down_right"))
                this.handle_rect_mousedown(e, ctrl_key, num, obj);

            switch (edit_mode) {
                case "surface":
                    this.mouse_surface(x, y, num);
                    break;
                case "multicolor":
                    this.mouse_sudoku(x, y, num, ctrl_key);
                    break;
                case "line":
                    if (submode === "3") {
                        this.mouse_linefree(x, y, num);
                    } else if (submode === "4") {
                        this.mouse_lineX(x, y, num);
                    } else {
                        this.mouse_line(x, y, num);
                    }
                    break;
                case "lineE":
                    if (submode === "3") {
                        this.mouse_lineEfree(x, y, num);
                    } else if (submode === "4") {
                        this.mouse_lineEX(x, y, num);
                    } else {
                        this.mouse_lineE(x, y, num);
                    }
                    break;
                case "wall":
                    this.mouse_wall(x, y, num);
                    break;
                case "number":
                    // Multi-selection mode: treat this just like sudoku mode if we're in
                    // a submode that can work with multiple cells
                    if (submode === "3" || submode === "9") {
                        this.mouse_numberS(x, y, num, submode);
                    } else if (this.number_multi_enabled())
                        this.mouse_sudoku(x, y, num, ctrl_key);
                    else
                        this.mouse_number(x, y, num);
                    if (pu.mouse_mode === "down_left") {
                        let isNumberS = ["3", "9", "11"].includes(submode)
                        let enableLoadButton = (!isNumberS && pu[pu.mode.qa].number[pu.cursol]) || (isNumberS && pu[pu.mode.qa].numberS[pu.cursolS]);
                        setControl("closeBtn_input3", "disabled", !enableLoadButton); // caneff: #923
                    }
                    break;
                case "symbol":
                    this.mouse_symbol(x, y, num);
                    break;
                case "cage":
                    this.mouse_cage(x, y, num);
                    break;
                case "special":
                    this.mouse_special(x, y, num);
                    break;
                case "board":
                    this.mouse_board(x, y, num);
                    break;
                case "move":
                    this.mouse_move(x, y, num);
                    break;
                case "combi":
                    this.mouse_combi(x, y, num);
                    break;
                case "sudoku":
                    this.mouse_sudoku(x, y, num, ctrl_key);
                    break;
            }
        }
    }

    // Double click: select all cells with the same value as the clicked cell
    // Todo: support other cell types
    dblmouseevent(x, y, num, ctrl_key = false) {
        let edit_mode = this.mode[this.mode.qa].edit_mode;
        let priority = ["number", "multicolor"];

        // Treat sudoku mode like number mode here
        if (edit_mode === "sudoku")
            edit_mode = "number";

        if (priority.includes(edit_mode)) {
            // Put the current mode as first priority
            priority.sort((a, b) => (b === edit_mode));

            if (!ctrl_key)
                this.selection = [];

            let remove = this.selection.indexOf(num) !== -1;

            let value;
            // Go through the available modes in priority order to search for a value
            // we can select other cells by
            for (let mode of priority) {
                if (mode === "multicolor") {
                    value = this.pu_q.surface[num] || this.pu_a.surface[num];
                    value = JSON.stringify(value);
                } else if (mode === "number") {
                    value = this.pu_q.number[num] || this.pu_a.number[num];
                }

                if (value) {
                    edit_mode = mode;
                    break;
                }
            }

            if (!value)
                return;

            // Normal sudoku values
            if (value) {
                for (let qa of ["pu_q", "pu_a"]) {
                    let puzzle = this[qa];

                    for (let c of this.centerlist) {
                        let match;
                        if (edit_mode === "multicolor") {
                            if (JSON.stringify(puzzle.surface[c]) === value)
                                match = true;
                        } else {
                            if (puzzle.number[c] && puzzle.number[c][0] === value[0])
                                match = true;
                        }

                        if (match) {
                            if (remove) {
                                var index = this.selection.indexOf(c);
                                if (index !== -1)
                                    this.selection.splice(index, 1);
                            } else if (this.selection.indexOf(c) === -1)
                                this.selection.push(c);
                        }
                    }
                }
            }
            this.redraw();
        }
    }

    //////////////////////////
    // surface
    //////////////////////////

    mouse_surface(x, y, num) {
        if (this.mouse_mode === "down_left") {
            if (!this.rect_surface_draw) {
                this.drawing = true;
                if (this.ondown_key === "touchstart") {
                    this.re_surface(num);
                } else {
                    this.re_surface_twobutton(num);
                }
                this.last = num;
            }
        } else if (this.mouse_mode === "down_right") {
            if (!this.rect_surface_draw) {
                this.drawing = true;
                this.re_surfaceR(num);
                this.last = num;
            }
        } else if (this.mouse_mode === "move") {
            this.re_surfacemove(num);
            this.last = num;
        } else if (this.mouse_mode === "up") {
            // If rectangular area is being selected, add all the cells now
            if (this.rect_surface_draw) {
                var color = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][1];
                if (this.rect_surface_secondary)
                    color = this.secondcolor;
                let cc = this.get_surface_color(color);

                this.undoredo_counter++;
                for (var k of this.selection) {
                    if (this.surface_remove)
                        this.remove_surface(k);
                    else
                        this.set_surface(k, color, cc);
                }

                // Reset all rectangle-drawing attributes
                this.rect_surface_draw = false;
                this.rect_surface_secondary = false;
                this.selection = [];
                this.redraw();
            }

            if (this.last > 0) {
                this.cursol = this.last;
            }
            this.drawing = false;
            this.drawing_mode = -1;
            this.last = -1;
        } else if (this.mouse_mode === "out") {
            this.drawing = false;
            this.drawing_mode = -1;
            this.last = -1;
        }
    }

    re_surface(num) {
        var color = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][1];
        var allowed_styles = [1, 8, 3, 4]; // Dark Grey, Grey, Light Grey, Black
        let rightclick_color = this.secondcolor;
        if (this[this.mode.qa].surface[num] && this[this.mode.qa].surface[num] === color && allowed_styles.includes(color)) {
            let cc = this.get_surface_color(rightclick_color);
            this.set_surface(num, rightclick_color, cc);
            this.drawing_mode = rightclick_color;
        } else if (this[this.mode.qa].surface[num] && (this[this.mode.qa].surface[num] === color || (this[this.mode.qa].surface[num] === rightclick_color && allowed_styles.includes(color)))) {
            this.remove_surface(num);
            this.drawing_mode = 0;
        } else {
            let cc = this.get_surface_color(color);
            this.set_surface(num, color, cc);
            this.drawing_mode = color;
        }
        this.redraw();
    }

    re_surface_twobutton(num) {
        var color = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][1];
        if (this[this.mode.qa].surface[num] && (this[this.mode.qa].surface[num] === color)) {
            this.remove_surface(num);
            this.drawing_mode = 0;
        } else {
            let cc = this.get_surface_color(color);
            this.set_surface(num, color, cc);
            this.drawing_mode = color;
        }
        this.redraw();
    }

    re_surfaceR(num) {
        let rightclick_color = this.secondcolor;
        if (this[this.mode.qa].surface[num] && this[this.mode.qa].surface[num] === rightclick_color) {
            this.remove_surface(num);
            this.drawing_mode = 0;
        } else {
            let cc = this.get_surface_color(rightclick_color);
            this.set_surface(num, rightclick_color, cc);
            this.drawing_mode = rightclick_color;
        }
        this.redraw();
    }

    re_surfacemove(num) {
        if (this.drawing) {
            if (this.drawing_mode === 0) {
                if (this[this.mode.qa].surface[num]) {
                    this.undoredo_counter++;
                    this.remove_surface(num);
                    this.redraw();
                }
            } else {
                let cc = this.get_surface_color(this.drawing_mode);
                if (!this[this.mode.qa].surface[num] || this[this.mode.qa].surface[num] !== this.drawing_mode ||
                    (this[this.mode.qa + "_col"].surface[num] && this[this.mode.qa + "_col"].surface[num] !== cc)) {
                    this.undoredo_counter++;
                    this.set_surface(num, this.drawing_mode, cc);
                    this.redraw();
                }
            }
        }
    }

    get_rgbcolor(choice) {
        switch (choice) {
            case 1:
                return Color.GREY_DARK_VERY;
                break;
            case 8:
                return Color.GREY;
                break;
            case 3:
                return Color.GREY_LIGHT;
                break;
            case 4:
                return Color.BLACK;
                break;
            case 2:
                return Color.GREEN_LIGHT_VERY;
                break;
            case 5:
                return Color.BLUE_LIGHT_VERY;
                break;
            case 6:
                return Color.RED_LIGHT;
                break;
            case 7:
                return Color.YELLOW;
                break;
            case 9:
                return Color.PINK_LIGHT;
                break;
            case 10:
                return Color.ORANGE_LIGHT;
                break;
            case 11:
                return Color.PURPLE_LIGHT;
                break;
            case 12:
                return Color.BROWN_LIGHT;
                break;
        }
    }

    //////////////////////////
    // line
    //////////////////////////

    line_key(a, b) {
        return (Math.min(a, b)).toString() + "," + (Math.max(a, b)).toString();
    }

    // For freelines, split into smaller pieces. Intended to be overriden by the specific class
    split_line(array, num) {
        var ret = [num];
        return ret;
    }

    // For freelines, check how many sublines will need updated so that lines are completed instead of being inverted
    line_change(array, lines, line_style) {
        var ret = [];
        for (let i = 0; i < lines.length; i++) {
            if (this[this.mode.qa][array][lines[i]] === line_style) {
                continue;
            }
            ret.push(lines[i])
        }
        return ret;
    }

    mouse_line(x, y, num) {
        if (this.mouse_mode === "down_left") {
            this.drawing = true;
            this.drawing_mode = 100;
            this.last = num;
        } else if (this.mouse_mode === "move") {
            if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] != "2" || this.types[0].indexOf(this.point[num].type) !== -1) { // Not diagonal or diagonally inside
                this.re_linemove(num);
                this.last = num;
            }
        } else if (this.mouse_mode === "up") {
            this.drawing = false;
            this.last = -1;
            this.drawing_mode = -1;
        } else if (this.mouse_mode === "out") {
            this.drawing = false;
            this.last = -1;
            this.drawing_mode = -1;
        }
    }

    //line,lineE,cage Drawing
    re_line(array, num, line_style, group_counter = 0) {
        if ((this[this.mode.qa][array][num] === line_style) || (this["pu_q"]["deletelineE"][num] === line_style)) {
            if (this.drawing_mode === 100) { // single line, edge
                if (group_counter > 0) { // for killer
                    this.record(array, num, group_counter);
                } else {
                    this.record(array, num);
                }
                if (array === "deletelineE") {
                    delete this["pu_q"][array][num];
                } else {
                    delete this[this.mode.qa][array][num];
                    if (this.custom_colors_on) {
                        delete this[this.mode.qa + "_col"][array][num];
                    }
                }
                if (group_counter > 0) {
                    this.record_replay(array, num, group_counter);
                } else {
                    this.record_replay(array, num);
                }
                if (group_counter === 0) { //group_counter > 0 belongs to automatic killer cage
                    this.drawing_mode = 0;
                }
            } else if (this.drawing_mode === 0) { // to draw in a stretch
                this.record(array, num, group_counter); // caneff: a free-line erase is one undo step (#1010)
                if (array === "deletelineE") {
                    delete this["pu_q"][array][num];
                } else {
                    delete this[this.mode.qa][array][num];
                    if (this.custom_colors_on) {
                        delete this[this.mode.qa + "_col"][array][num];
                    }
                }
                if (group_counter > 0) {
                    this.record_replay(array, num, group_counter);
                } else {
                    this.record_replay(array, num);
                }
            }
        } else {
            if (this.drawing_mode === 100) { // single line, edge
                if (group_counter > 0) {
                    this.record(array, num, group_counter);
                } else {
                    this.record(array, num);
                }
                if (array === "deletelineE") {
                    this["pu_q"][array][num] = line_style;
                } else {
                    this[this.mode.qa][array][num] = line_style;
                    if (this.custom_colors_on) {
                        let cc = this.get_customcolor();
                        if (!cc || tinycolor.equals(cc, CustomColor.default_line_style_color(line_style))) {
                            delete this[this.mode.qa + "_col"][array][num];
                        } else {
                            this[this.mode.qa + "_col"][array][num] = cc;
                        }
                    }
                }
                if (group_counter > 0) {
                    this.record_replay(array, num, group_counter);
                } else {
                    this.record_replay(array, num);
                }
                if (group_counter === 0) { //group_counter > 0 belongs to automatic killer cage
                    this.drawing_mode = line_style;
                }
            } else if (this.drawing_mode === line_style) { // to draw in a stretch
                if (group_counter > 0) {
                    this.record(array, num, group_counter);
                } else {
                    this.record(array, num);
                }
                if (array === "deletelineE") {
                    this["pu_q"][array][num] = line_style;
                } else {
                    this[this.mode.qa][array][num] = line_style;
                    if (this.custom_colors_on) {
                        let cc = this.get_customcolor();
                        if (!cc || tinycolor.equals(cc, CustomColor.default_line_style_color(line_style))) {
                            delete this[this.mode.qa + "_col"][array][num];
                        } else {
                            this[this.mode.qa + "_col"][array][num] = cc;
                        }
                    }
                }
                if (group_counter > 0) {
                    this.record_replay(array, num, group_counter);
                } else {
                    this.record_replay(array, num);
                }
            }
        }
    }

    re_linemove(num) {
        if (this.drawing && this.last != num) {
            var line_style = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][1];
            var array;
            if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === "1") {
                if (this.point[num].adjacent.indexOf(parseInt(this.last)) != -1) {
                    array = "line";
                    var key = (Math.min(num, this.last)).toString() + "," + (Math.max(num, this.last)).toString();
                    this.re_line(array, key, line_style);
                }
            } else if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === "2") {
                if (this.point[num].adjacent.indexOf(parseInt(this.last)) != -1 || this.point[num].adjacent_dia.indexOf(parseInt(this.last)) != -1) {
                    array = "line";
                    var key = (Math.min(num, this.last)).toString() + "," + (Math.max(num, this.last)).toString();
                    this.re_line(array, key, line_style);
                }
            } else if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === "5") { //centerline
                if (this.point[num].neighbor.indexOf(parseInt(this.last)) != -1) {
                    array = "line";
                    var key = (Math.min(num, this.last)).toString() + "," + (Math.max(num, this.last)).toString();
                    this.re_line(array, key, line_style);
                }
            }
            this.redraw();
        }
    }

    mouse_linefree(x, y, num) {
        if (this.mouse_mode === "down_left") {
            this.drawing = true;
            this.drawing_mode = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][1];
            this.last = num;
            this.freelinecircle_g[0] = num;
            this.redraw(); // This is needed so that the circle appears for aid
        } else if (this.mouse_mode === "move") {
            if (this.drawing && this.last != num) {
                this.freelinecircle_g[1] = num;
                this.redraw(); // This is needed so that the circle appears for aid
            }
        } else if (this.mouse_mode === "up") {
            this.re_lineup_free(num);
            this.drawing = false;
            this.freelinecircle_g = [-1, -1];
            this.last = -1;
            this.drawing_mode = -1;
            this.redraw();
        } else if (this.mouse_mode === "out") {
            this.drawing = false;
            this.freelinecircle_g = [-1, -1];
            this.last = -1;
            this.drawing_mode = -1;
            this.redraw();
        }
    }

    re_lineup_free(num) {
        if (num != this.last && this.last != -1) {
            var key = (Math.min(num, this.last)).toString() + "," + (Math.max(num, this.last)).toString();
            var lines = this.split_line("line", key);
            var update = this.line_change("line", lines, this.drawing_mode);
            var style = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][1];

            if (!((update.length === 0 && lines.length === 1) || update.length === 1)) {
                this.undoredo_counter = this.undoredo_counter + 1;
            }

            if (update.length === 0) {
                this.drawing_mode = 0;
                update = lines;
            }

            for (let i = 0; i < update.length; i++) {
                this.re_line("line", update[i], style, this.undoredo_counter);
            }
        }

    }

    mouse_lineX(x, y, num) {
        if (this.mouse_mode === "down_left") {
            this.re_lineX(num);
        }
    }

    re_lineX(num) {
        if (this[this.mode.qa].line[num] && this[this.mode.qa].line[num] === 98) { // Cross mark (x)
            this.record("line", num);
            delete this[this.mode.qa].line[num];
            if (this.custom_colors_on) {
                delete this[this.mode.qa + "_col"].line[num];
            }
            this.record_replay("line", num);
        } else {
            this.record("line", num);
            this[this.mode.qa].line[num] = 98;
            if (this.custom_colors_on) {
                let cc = this.get_customcolor();
                if (!cc || tinycolor.equals(cc, CustomColor.default_line_style_color(98))) {
                    delete this[this.mode.qa + "_col"].line[num];
                } else {
                    this[this.mode.qa + "_col"].line[num] = cc;
                }
            }
            this.record_replay("line", num);
        }
        this.redraw();
    }

    //////////////////////////
    // lineE
    //////////////////////////

    mouse_lineE(x, y, num) {
        if (this.mouse_mode === "down_left") {
            this.drawing = true;
            this.drawing_mode = 100;
            this.last = num;
        } else if (this.mouse_mode === "move") {
            if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] != "2" || this.types[1].indexOf(this.point[num].type) !== -1) { //対角線でないor対角線で内側
                this.re_linemoveE(num);
                this.last = num;
            }
        } else if (this.mouse_mode === "up") {
            this.drawing = false;
            this.last = -1;
            this.drawing_mode = -1;
        } else if (this.mouse_mode === "out") {
            this.drawing = false;
            this.last = -1;
            this.drawing_mode = -1;
        }
    }

    re_linemoveE(num) {
        if (this.drawing && this.last != num) {
            var line_style = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][1];
            var array;
            if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === "1") {
                if (this.point[num].adjacent.indexOf(parseInt(this.last)) != -1) {
                    array = "lineE";
                    var key = (Math.min(num, this.last)).toString() + "," + (Math.max(num, this.last)).toString();
                    this.re_line(array, key, line_style);
                }
            } else if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === "2") {
                if (this.point[num].adjacent.indexOf(parseInt(this.last)) != -1 || this.point[num].adjacent_dia.indexOf(parseInt(this.last)) != -1) {
                    array = "lineE";
                    var key = (Math.min(num, this.last)).toString() + "," + (Math.max(num, this.last)).toString();
                    this.re_line(array, key, line_style);
                }
            } else if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === "5") {
                if (this.point[num].adjacent.indexOf(parseInt(this.last)) != -1) {
                    array = "deletelineE";
                    var key = (Math.min(num, this.last)).toString() + "," + (Math.max(num, this.last)).toString();
                    this.re_line(array, key, 1);
                }
            } else if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === "6") { // half edge
                if (this.point[num].edge_to_vertex.indexOf(parseInt(this.last)) != -1) {
                    array = "lineE";
                    var key = (Math.min(num, this.last)).toString() + "," + (Math.max(num, this.last)).toString();
                    this.re_line(array, key, line_style);
                }
            }
            this.redraw();
        }
    }

    mouse_lineEfree(x, y, num) {
        if (this.mouse_mode === "down_left") {
            this.drawing = true;
            this.drawing_mode = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][1];
            this.last = num;
            this.freelinecircle_g[0] = num;
            this.redraw();
        } else if (this.mouse_mode === "move") {
            if (this.drawing && this.last != num) {
                this.freelinecircle_g[1] = num;
                this.redraw();
            }
        } else if (this.mouse_mode === "up") {
            this.re_lineEup_free(num);
            this.drawing = false;
            this.freelinecircle_g = [-1, -1];
            this.last = -1;
            this.drawing_mode = -1;
            this.redraw();
        } else if (this.mouse_mode === "out") {
            this.drawing = false;
            this.freelinecircle_g = [-1, -1];
            this.last = -1;
            this.drawing_mode = -1;
            this.redraw();
        }
    }

    re_lineEup_free(num) {
        if (num != this.last && this.last != -1) {
            var key = (Math.min(num, this.last)).toString() + "," + (Math.max(num, this.last)).toString();
            var lines = this.split_line("lineE", key);
            var update = this.line_change("lineE", lines, this.drawing_mode);
            var style = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][1];
            if (!((update.length === 0 && lines.length === 1) || update.length === 1)) {
                this.undoredo_counter = this.undoredo_counter + 1;
            }

            if (update.length === 0) {
                this.drawing_mode = 0;
                update = lines;
            }
            for (let i = 0; i < update.length; i++) {
                this.re_line("lineE", update[i], style, this.undoredo_counter);
            }
        }
    }

    mouse_lineEX(x, y, num) {
        if (this.mouse_mode === "down_left") {
            this.re_lineEX(num);
        }
    }

    re_lineEX(num) {
        if (this[this.mode.qa].lineE[num] && this[this.mode.qa].lineE[num] === 98) { //×印
            this.record("lineE", num);
            delete this[this.mode.qa].lineE[num];
            if (this.custom_colors_on) {
                delete this[this.mode.qa + "_col"].lineE[num];
            }
            this.record_replay("lineE", num);
        } else {
            this.record("lineE", num);
            this[this.mode.qa].lineE[num] = 98;
            if (this.custom_colors_on) {
                let cc = this.get_customcolor();
                if (!cc || tinycolor.equals(cc, CustomColor.default_line_style_color(98))) {
                    delete this[this.mode.qa + "_col"].lineE[num];
                } else {
                    this[this.mode.qa + "_col"].lineE[num] = cc;
                }
            }
            this.record_replay("lineE", num);
        }
        this.redraw();
    }

    //////////////////////////
    // wall
    //////////////////////////

    mouse_wall(x, y, num) {
        if (this.mouse_mode === "down_left") {
            this.drawing = true;
            this.drawing_mode = 100;
            this.last = num;
            this.type = this.type_set();
        } else if (this.mouse_mode === "move") {
            this.re_wallmove(num);
            this.last = num;
        } else if (this.mouse_mode === "up") {
            this.drawing = false;
            this.last = -1;
            this.type = this.type_set();
        } else if (this.mouse_mode === "out") {
            this.drawing = false;
            this.last = -1;
            this.type = this.type_set();
        }
    }

    re_wallmove(num) {
        if (this.drawing && this.last != num) {
            var line_style = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][1];
            var array;
            if (this.point[num].adjacent.indexOf(parseInt(this.last)) != -1) { //隣接していたら
                array = "wall";
                var key = (Math.min(num, this.last)).toString() + "," + (Math.max(num, this.last)).toString();
                this.re_line(array, key, line_style);
            }
            this.redraw();
        }
    }

    //////////////////////////
    // number
    //////////////////////////

    mouse_number(x, y, num) {
        if (this.mouse_mode === "down_left") {
            this.drawing = true;
            this.last = num;
            this.lastx = x;
            this.lasty = y;
            this.cursol = num;

            // Remember cursolS
            if (this.grid_is_square()) {
                if (!this.cellsoutsideFrame.includes(this.cursol)) {
                    this.cursolS = 4 * (this.cursol + this.nx0 * this.ny0);
                }
            }
            this.redraw();
        } else if (this.mouse_mode === "down_right") {
            this.cursol = num;

            // Remember cursolS
            if (this.grid_is_square()) {
                if (!this.cellsoutsideFrame.includes(this.cursol)) {
                    this.cursolS = 4 * (this.cursol + this.nx0 * this.ny0);
                }
            }
            this.redraw();
        } else if (this.mouse_mode === "move") {
            if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === "2" && this.drawing) {
                this.re_numberarrow(x, y);
            }
        } else if (this.mouse_mode === "up") {
            this.drawing = false;
            this.last = -1;
        } else if (this.mouse_mode === "out") {
            this.drawing = false;
            this.last = -1;
        }
    }

    mouse_numberS(x, y, num, submode) {
        if (this.mouse_mode === "down_left") {
            this.cursolS = num;

            // Remember cursol
            if (this.grid_is_square()) {
                if (submode === "3") {
                    this.cursol = parseInt(this.cursolS / 4) - this.nx0 * this.ny0;
                    this.selection = [this.cursol]; // update selection
                } else if (submode === "9") {
                    this.cursol = parseInt(this.cursolS / 4) - 2 * this.nx0 * this.ny0;
                    this.selection = [this.cursol]; // update selection
                }
            }
            this.redraw();
        } else if (this.mouse_mode === "down_right") {
            this.cursolS = num;
            this.redraw();
        }
    }

    mouse_sudoku(x, y, num, ctrl_key = false) {
        // if (this.point[num].type === 0) {}  // Add this line, to ignore corners and allow diagonal selection, and set type = [0, 1]
        if (this.mouse_mode === "down_left") {
            num = this.coord_p_edgex(x, y, 0.15); // reducing the bounding box for edge cells to be less aggressive
            this.drawing = true;
            if (!ctrl_key) {
                this.selection = [];
            }
            // find if num already exist
            let num_index = this.selection.indexOf(num);
            if (num_index === -1) {
                this.selection.push(num);
            } else if (ctrl_key) {
                this.selection.splice(num_index, 1);
            }
            this.cursol = num;

            // Remember cursolS
            if (this.grid_is_square()) {
                if (!this.cellsoutsideFrame.includes(this.cursol)) {
                    this.cursolS = 4 * (this.cursol + this.nx0 * this.ny0);
                }
            }
            this.redraw();
        } else if (this.mouse_mode === "move") {
            const selected = this.selection.length; // this branch only adds or only takes off (#988)
            // if the first selected position is edge then do not consider move
            if (this.cursol && this.cursol >= this.nx0 * this.ny0 &&
                this.gridtype !== "iso" && this.gridtype !== "tetrakis_square" && this.gridtype !== "truncated_square" &&
                this.gridtype !== "snub_square" && this.gridtype !== "cairo_pentagonal" &&
                this.gridtype !== "rhombitrihexagonal" && this.gridtype !== "deltoidal_trihexagonal" &&
                this.gridtype !== "penrose_P3") {
                // do nothing
            } else if (this.select_remove && this.drawing) {
                let i = this.selection.indexOf(num);
                if (i !== -1)
                    this.selection.splice(i, 1);
            } else if (!this.selection.includes(num) && this.drawing) {
                // Add to selection only if the num is type 0
                if (this.types[0].indexOf(this.point[num].type) !== -1)
                    this.selection.push(num);
            }
            if (this.selection.length !== selected) {
                this.redraw();
            }
        } else if (this.mouse_mode === "up") {
            this.drawing = false;
        } else if (this.mouse_mode === "out") {
            this.drawing = false;
        }
    }

    re_numberarrow(x, y, num) {
        var arrowdirection;
        if (this.last != -1) {
            //方向取得
            if ((x - this.lastx) ** 2 + (y - this.lasty) ** 2 > (0.3 * this.size) ** 2) {
                arrowdirection = this.direction_arrow8(x, y, this.lastx, this.lasty);
            } else {
                return;
            }
            //内容取得
            var con;
            if (this[this.mode.qa].number[this.cursol]) {
                con = this[this.mode.qa].number[this.cursol][0];
            } else {
                con = "";
            }
            //上書き
            var number;
            if (arrowdirection != undefined) {
                this.record("number", this.cursol);
                if (con.slice(-2) === "_" + arrowdirection) {
                    number = con.slice(0, -2);
                } else if (con.slice(-2, -1) === "_") {
                    number = con.slice(0, -1) + arrowdirection;
                } else {
                    number = con + "_" + arrowdirection;
                }

                let edit_mode = this.mode[this.mode.qa].edit_mode;
                let submode = this.mode[this.mode.qa][edit_mode];
                let orientation = submode[2] && submode[2] !== 'R' ? [submode[2]] : [];
                this[this.mode.qa].number[this.cursol] = [number, submode[1], "2", ...orientation];
                this.record_replay("number", this.cursol);
                this.drawing = false;
                this.last = -1;
                this.redraw();
            }
        }
    }

    direction_arrow8(x, y) {
    } //override
    direction_arrow4(x, y) {
    } //override

    //////////////////////////
    // symbol
    //////////////////////////

    mouse_symbol(x, y, num) {
        if (this.mouse_mode === "down_left") {
            this.cursol = num;
            if (this.panel_shown && !this.onoff_symbolmode_list[this.mode[this.mode.qa].symbol[0]]) {
                if (0 <= panel_pu.edit_num && panel_pu.edit_num <= 8) {
                    this.key_number((panel_pu.edit_num + 1).toString());
                } else if (panel_pu.edit_num === 9) {
                    this.key_number((panel_pu.edit_num - 9).toString());
                } else if (panel_pu.edit_num === 11) {
                    this.key_space();
                }
            }
            this.redraw();
        } else if (this.mouse_mode === "down_right") {
            this.cursol = num;
            this.redraw();
        }
    }

    //////////////////////////
    // cage
    //////////////////////////

    mouse_cage(x, y, num) {
        const submode = this.mode[this.mode.qa].cage[0];
        if (submode === "1") /* Killer */{
            if (this.mouse_mode === "down_left") {
                this.drawing = true;
                // find if num already exist
                let num_index = this.cageselection.indexOf(num);
                if (num_index === -1) {
                    this.cageselection.push(num);
                }
                if (!this.selection.includes(num)) {
                    this.selection.push(num);
                }
                this.redraw();
                this.cursol = num;
            } else if (this.mouse_mode === "move") {
                if (this.drawing) {
                    if (!this.cageselection.includes(num)) {
                        this.cageselection.push(num);
                    }
                    if (!this.selection.includes(num)) {
                        this.selection.push(num);
                    }
                    this.redraw();
                } else {
                    this.cageselection = [];
                }
            } else if (this.mouse_mode === "up") /* Releasing the mouse with a cage selection */ {
                this.drawing = false;
                let cageexist_status = false;
                let skip_cages = false;
                let array = "cage";
                let key;


                let line_style = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][1];
                // Find if any cell of the new cage has outside half grid cells then skip
                for (let i = 0; i < this.cageselection.length; i++) {
                    if (this.cell_outside(this.cageselection[i])) {
                        cageexist_status = true;
                        skip_cages = true;
                        break;
                    }
                }


                if (this.cageselection.length > 1) {
                    for (let i = 0; i < this.cageselection.length; i++) {
                        let context = this.get_cage_context(this.cageselection[i], array);
                        if (!this.flood_cage(this.cageselection[i], context[1], context[0], array)[0]) {
                            cageexist_status = true;
                        }
                    }

                    if (!cageexist_status) {
                        // undo redo group counter
                        this.undoredo_counter = this.undoredo_counter + 1;
                        // remember drawing_mode
                        let draw_mode = this.drawing_mode;
                        this.drawing_mode = 100;
                        let segments = this.cage_for_selection(this.cageselection);
                        for (let i = 0; i < 2; i++) {
                            for (let j = 0; j < segments[i].length; j++) {
                                if (this[this.mode.qa][array][segments[i][j]] !== line_style) {
                                    this.re_line(array, segments[i][j], line_style, this.undoredo_counter);
                                }
                            }
                        }
                        this.drawing_mode = draw_mode;
                    }
                } else if (!skip_cages) {
                    let context = this.get_cage_context(this.cageselection[0], array);
                    let result = this.flood_cage(this.cageselection[0], context[1], context[0], array);
                    let not_in_cage = result[0];
                    let found_cage = result[1];
                    this.undoredo_counter = this.undoredo_counter + 1;
                    // remember drawing_mode
                    let draw_mode = this.drawing_mode;
                    this.drawing_mode = 100;
                    if (not_in_cage) /* Draw a 1x1 Cage */ {
                        let segments = this.cage_for_selection(this.cageselection);
                        for (let i = 0; i < 2; i++) {
                            for (let j = 0; j < segments[i].length; j++) {
                                if (this[this.mode.qa][array][segments[i][j]] !== line_style) {
                                    this.re_line(array, segments[i][j], line_style, this.undoredo_counter);
                                }

                            }
                        }
                    } else {
                        let need_erase = true;
                        let segments = this.cage_for_selection(found_cage);
                        for (let i = 0; i < segments[0].length; i++) /* Try to restyle the cage */ {
                            if (this[this.mode.qa][array][segments[0][i]] !== line_style) {
                                this.re_line(array, segments[0][i], line_style, this.undoredo_counter);
                                need_erase = false;
                            }
                        }

                        if (need_erase) /* Same style */ {
                            let perimeter = [];
                            let outside = [];
                            for (let i = 0; i < found_cage.length; i++) {
                                let cell = found_cage[i];
                                for (let j = 0; j < this.point[cell].adjacent.length; j++) {
                                    if (found_cage.indexOf(this.point[cell].adjacent[j]) === -1) {
                                        perimeter.push(cell);
                                        outside.push(this.point[cell].adjacent[j]);
                                    }
                                }
                            }
                            perimeter = [...new Set(perimeter)];
                            outside = [...new Set(outside)];

                            let sub_cages = perimeter.map((x) => this.flood_cage(x, [], true, array)).map((x) => x[0] ? [] : x[1]);
                            let sup_cages = outside.map((x) => this.flood_cage(x, this.get_cage_context(x, array)[1], this.get_cage_context(x, array)[0], array)).map((x) => x[0] ? [] : x[1]);

                            let sub_result = new Set([]);
                            let has_been_filled = false;
                            let sup_result = new Set([]);
                            for (let i = 0; i < sub_cages.length; i++) {
                                let cage = sub_cages[i];
                                if (cage.length < found_cage.length) {
                                    let cage_segments = this.cage_for_selection(cage);
                                    sub_result = sub_result.union(new Set(cage_segments[0].concat(cage_segments[1])));
                                }
                            }
                            for (let i = 0; i < sup_cages.length; i++) {
                                let cage = sup_cages[i];
                                if (cage.length > 0) {
                                    let cage_segments = this.cage_for_selection(cage);
                                    let segments_as_set = new Set(cage_segments[0].concat(cage_segments[1]))
                                    if (!has_been_filled) {
                                        sup_result = segments_as_set;
                                    } else {
                                        sup_result = sup_result.intersection(segments_as_set);
                                    }
                                }
                            }
                            // When removing a cage, we want to make sure that other cages do not become invalid as a result. By taking
                            // The intersection of all supercages and the union of all subcages, we ensure that this is the case
                            let exclude = sub_result.union(sup_result);
                            for (let i = 0; i < 2; i++) {
                                for (let j = 0; j < segments[i].length; j++) {
                                    if (this[this.mode.qa][array][segments[i][j]] !== [] && !exclude.has(segments[i][j])) {
                                        this.re_line(array, segments[i][j], this[this.mode.qa][array][segments[i][j]], this.undoredo_counter);
                                    }

                                }
                            }
                        } else {
                            for (let i = 0; i < segments[1].length; i++) {
                                if (this[this.mode.qa][array][segments[1][i]] !== line_style) {
                                    this.re_line(array, segments[1][i], line_style, this.undoredo_counter);
                                }
                            }
                        }
                        this.drawing_mode = draw_mode;
                    }
                }
                // reset variables
                this.cageselection = [];
                this.selection = [];

                // Draw up cages
                this.redraw();

            } else if (this.mouse_mode === "out") {
                // reset variables
                this.selection = [];

                this.drawing = false;
            }
        } else if (submode === "2") /* Free */ {
            if (this.mouse_mode === "down_left") {
                this.drawing = true;
                this.drawing_mode = 100;
                this.last = num;
            } else if (this.mouse_mode === "move") {
                this.re_linecage(num);
                this.last = num;
            } else if (this.mouse_mode === "up") {
                this.drawing = false;
                this.last = -1;
            } else if (this.mouse_mode === "out") {
                this.drawing = false;
                this.last = -1;
            }
        }
    }

    // Return the cage segments given a selection
    cage_for_selection(selection) {
        let key;
        let output = [[], []];
        let cage_vertices = [];
        let cage_edges = [];
        let inside_vertices = [];
        for (let i = 0; i < selection.length; i++) {
            cage_edges = cage_edges.concat(this.point[selection[i]].neighbor);
            cage_vertices = cage_vertices.concat(this.point[selection[i]].surround);
        }
        cage_edges = [...new Set(cage_edges)];
        cage_vertices = [...new Set(cage_vertices)];

        for (let i = 0; i < cage_vertices.length; i++) /* check what are the vertices that are fully contained in the cage */ {
            if (this.point[cage_vertices[i]].neighbor.filter(val => selection.includes(val)).length == this.point[cage_vertices[i]].edge_to_vertex.length) {
                inside_vertices.push(cage_vertices[i]);
            }
        }

        for (let i = 0; i < cage_edges.length; i++) {
            let edge = this.point[cage_edges[i]];
            let cell_0_in = selection.includes(edge.neighbor[0]);
            let cell_1_in = selection.includes(edge.neighbor[1]);
            if (cell_0_in !== cell_1_in) {
                let p0 = this.corner_table[cell_0_in ? edge.neighbor[0] : edge.neighbor[1]][edge.edge_to_vertex[0]];
                let p1 = this.corner_table[cell_0_in ? edge.neighbor[0] : edge.neighbor[1]][edge.edge_to_vertex[1]];
                key = (Math.min(p0, p1).toString() + "," + Math.max(p0, p1).toString());
                output[0].push(key);
            } else if (cell_0_in && cell_1_in) {
                for (let j = 0; j < 2; j++) {
                    if (!inside_vertices.includes(edge.edge_to_vertex[j])) {
                        let p0 = this.corner_table[edge.neighbor[0]][edge.edge_to_vertex[j]];
                        let p1 = this.corner_table[edge.neighbor[1]][edge.edge_to_vertex[j]];
                        key = (Math.min(p0, p1).toString() + "," + Math.max(p0, p1).toString());
                        output[1].push(key);
                    }
                }
            }
        }

        return output;
    }

    // From a given cell and context, returns [not_in_cage, cage], where not_in_cage is a boolean
    // That is true if the cell is not in a cage, and cage is the array of all cells of the found
    // Cage otherwise
    flood_cage(cell, context, full, array) {
        let found_cage = [];
        let cage_queue = [cell];
        let not_in_cage = false;
        while (cage_queue.length > 0) {
            let cell = cage_queue.shift();
            found_cage.push(cell);
            if (this.cell_outside(cell) || !this.corner_table[cell]) {
                not_in_cage = true;
                break;
            }
            if (!!this.point[cell].neighbor) {
                for (let i = 0; i < this.point[cell].neighbor.length; i++) {
                    let edge = this.point[cell].neighbor[i];
                    let p0 = this.corner_table[cell][this.point[edge].edge_to_vertex[0]];
                    let p1 = this.corner_table[cell][this.point[edge].edge_to_vertex[1]];
                    let inner_cage_edge = (Math.min(p0, p1).toString() + "," + Math.max(p0, p1).toString());
                    if (!this[this.mode.qa][array][inner_cage_edge]) {
                        if (this.point[edge].neighbor.length === 2) {
                            let outer_cell = this.point[edge].neighbor[0] == cell ? this.point[edge].neighbor[1] : this.point[edge].neighbor[0];
                            if ((full || context.indexOf(outer_cell) !== -1)) {
                                if (cage_queue.indexOf(outer_cell) === -1 && found_cage.indexOf(outer_cell) === -1) {
                                    cage_queue.push(outer_cell);
                                }
                            } else {
                                not_in_cage = true;
                                break;
                            }
                        } else {
                            not_in_cage = true;
                            break;
                        }
                    }
                }
            }
        }
        let output = [not_in_cage, found_cage];
        return output;
    }

    get_cage_context(cell, array) {
        // Find the "context" of the cell. That is, the smallest region that is fully defined
        // by cage segments on the outside of it. As an example:
        // AAAA
        // A-xA
        // A-AA
        // AAA-
        // If A is a cage, the context of x is the two - cells fully surrounded by As, plus x
        let full = false;
        let context = [];
        let flood_queue = [];
        let outsides = [];
        flood_queue.push(cell);
        while (flood_queue.length > 0) {
            let cell = flood_queue.shift();
            context.push(cell);
            if (this.cell_outside(cell)) {
                full = true;
                break;
            }
            if (!!this.point[cell]) {
                for (let i = 0; i < this.point[cell].neighbor.length; i++) {
                    let edge = this.point[cell].neighbor[i];
                    if (this.point[edge].neighbor.length === 1) /* Reached the outside */{
                        full = true;
                        break;
                    } else {
                        let outer_cell = this.point[edge].neighbor[0] == cell ? this.point[edge].neighbor[1] : this.point[edge].neighbor[0];
                        if (flood_queue.indexOf(outer_cell) === -1 && context.indexOf(outer_cell) === -1) {
                            if (!this.corner_table[outer_cell]) {
                                full = true;
                                break;
                            }
                            let p0 = this.corner_table[outer_cell][this.point[edge].edge_to_vertex[0]];
                            let p1 = this.corner_table[outer_cell][this.point[edge].edge_to_vertex[1]];
                            let outer_cage_edge = (Math.min(p0, p1).toString() + "," + Math.max(p0, p1).toString());
                            if (!this[this.mode.qa][array][outer_cage_edge]) {
                                this.remove_from_array(outsides, outer_cell);
                                flood_queue.push(outer_cell);
                            } else {
                                outsides.push(outer_cell);
                            }
                        }
                    }
                }
                if (full) {
                    break;
                }
            }
        }
        if (!full) {
            // The context should not contain any holes. For every cell in outsides, we check if we can reach
            // the outside of the grid. If we cannot, we add the hole defined by that cell to the context
            while (outsides.length > 0) {
                let temp_queue = [outsides.shift()];
                let temp_area = [];
                let reached_outside = false;
                while (temp_queue.length > 0) {
                    let cell = temp_queue.shift();
                    temp_area.push(cell);
                    if (this.cell_outside(cell) || !this.corner_table[cell]) {
                        reached_outside = true;
                        break;
                    }
                    if (!!this.point[cell].neighbor) {
                        for (let i = 0; i < this.point[cell].neighbor.length; i++) {
                            let edge = this.point[cell].neighbor[i];
                            if (this.point[edge].neighbor.length === 1) /* Reached the outside */{
                                reached_outside = true;
                                break;
                            } else {
                                let outer_cell = this.point[edge].neighbor[0] == cell ? this.point[edge].neighbor[1] : this.point[edge].neighbor[0];
                                if (context.indexOf(outer_cell) === -1) {
                                    if (temp_queue.indexOf(outer_cell) === -1 && temp_area.indexOf(outer_cell) === -1) {
                                        temp_queue.push(outer_cell);
                                    }
                                    this.remove_from_array(outsides, outer_cell);
                                }
                            }
                        }
                        if (reached_outside) {
                            break;
                        }
                    }
                }
                if (!reached_outside) {
                    context = context.concat(temp_area);
                }
            }
        }
        let output = [full, context];
        return output;
    }

    // Returns true if a cell is partly outside
    cell_outside(cell) {
        if (!cell) {
            return true;
        }
        for (let i = 0; i < this.point[cell].surround.length; i++) {
            if (!this.between_points({x: -1, y: -1}, {
                x: this.canvasx + 1,
                y: this.canvasy + 1
            }, this.point[this.point[cell].surround[i]])) {
                return true;
            }
        }
        return false;
    }

    re_linecage(num) {
        if (this.drawing && this.last != num) {
            var line_style = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][1];
            var array;
            if (this.point[num].adjacent.indexOf(parseInt(this.last)) != -1) { // If they are adjacent
                array = "cage";
                var key = (Math.min(num, this.last)).toString() + "," + (Math.max(num, this.last)).toString();
                this.re_line(array, key, line_style);
            }
            this.redraw();
        }
    }

    //////////////////////////
    // special
    //////////////////////////

    mouse_special(x, y, num) {
        if (this.mouse_mode === "down_left") {
            if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === "polygon") {
                this.re_polygondown(num);
            } else if (this.types[0].indexOf(this.point[num].type) !== -1) {
                this.re_specialdown(num, this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0]);
            }
        } else if (this.mouse_mode === "move") {
            if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === "polygon") {
                this.re_polygonmove(num);
            } else if (this.drawing && this.types[0].indexOf(this.point[num].type) !== -1 && num != this.last) {
                this.re_special(num, this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0]);
            }
        } else if (this.mouse_mode === "up") {
            if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] != "polygon") {
                if (this.point[num].use === 1) {
                    if (this.types[0].indexOf(this.point[num].type) !== -1) {
                        this.re_specialup(num, this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0]);
                    }
                }
                this.re_specialend(this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0]); // caneff: #847
                this.drawing = false;
                this.last = -1;
                this.redraw();
            }
        } else if (this.mouse_mode === "out") {
            this.re_specialup(this.last, this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0]);
            this.re_specialend(this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0]); // caneff: #847
            this.drawing = false;
            this.last = -1;
            this.redraw();
        }
    }

    // caneff: a press on the tip or the bulb of a thermometer of 2 or more cells picks it up: the drag then shortens or
    // lengthens that one thermometer from that end, and the stroke is one undo step (#847, #867). A bulb press that never
    // moves is a click, which clears the thermometer on release. A cell that is a bulb is picked up by the bulb, also when it
    // is another thermometer's tip.
    re_specialpickup(num, arr) {
        if (arr !== "thermo" && arr !== "nobulbthermo") {
            return null;
        }
        const list = this[this.mode.qa][arr];
        for (let i = list.length - 1; i >= 0; i--) {
            if (list[i] && list[i].length >= 2 && list[i][0] === num) {
                return {index: i, bulb: true};
            }
        }
        if (list.some((cells) => cells && cells[0] === num)) {
            return null;
        }
        for (let i = list.length - 1; i >= 0; i--) {
            if (list[i] && list[i].length >= 2 && list[i].slice(-1)[0] === num) {
                return {index: i, bulb: false};
            }
        }
        return null;
    }

    // caneff: ends a stroke that picked a thermometer up (#847); a stroke that changed no cell leaves no undo step
    re_specialend(arr) {
        const edit = this.special_edit;
        this.special_edit = null;
        if (!edit || edit.pending) {
            return;
        }
        const qa = this.mode.qa;
        if (JSON.stringify(this[qa][arr][edit.index]) === edit.before) { // nothing changed: no undo step
            this[qa].command_undo.pop();
            this[qa + "_col"].command_undo.pop();
        } else {
            this.record_replay(arr, edit.index);
        }
    }

    // caneff: the history entry and the copy of the picked thermometer's list, so no other history entry shares it (#847). A
    // bulb press waits for the first move to do it: until then it is a click, which runs the old path, #867.
    re_specialcopy(arr) {
        const edit = this.special_edit;
        this.record(arr, edit.index);
        this[this.mode.qa][arr][edit.index] = this[this.mode.qa][arr][edit.index].slice();
        edit.before = JSON.stringify(this[this.mode.qa][arr][edit.index]);
        edit.pending = false;
    }

    re_specialdown(num, arr) {
        this.special_edit = null; // caneff: #847
        const pickup = this.re_specialpickup(num, arr);
        if (pickup) { // caneff: pick the thermometer up (#847, #867)
            this.special_edit = {index: pickup.index, bulb: pickup.bulb, pending: pickup.bulb};
            if (!pickup.bulb) {
                this.re_specialcopy(arr);
            }
            this.drawing = true;
            this.last = num;
            return;
        }
        this.record(arr, -1);
        this[this.mode.qa][arr].push([num]);
        this.record_replay(arr, -1);
        this.drawing = true;
        this.last = num;
    }

    re_special(num, arr) {
        const picked = this.special_edit; // caneff: the stroke picked a thermometer up, which keeps its colour and 2 cells (#847)
        const adjacent = this.point[num].adjacent.indexOf(parseInt(this.last)) != -1 || this.point[num].adjacent_dia.indexOf(parseInt(this.last)) != -1;
        if (picked && picked.pending && adjacent) { // caneff: #867
            this.re_specialcopy(arr);
        }
        const cells = picked ? this[this.mode.qa][arr][picked.index] : this[this.mode.qa][arr].slice(-1)[0];
        if (adjacent) { // If they are adjacent
            if (picked && picked.bulb) { // caneff: a bulb pick-up edits the front (#867)
                if (cells[1] === num) {
                    if (cells.length <= 2) {
                        return;
                    }
                    cells.shift();
                } else {
                    cells.unshift(num);
                }
            } else if (cells.slice(-2)[0] === num) {
                if (picked && cells.length <= 2) { // caneff: #847
                    return;
                }
                cells.pop();
            } else {
                cells.push(num);
            }
            this.last = num;
        }
        if (!picked && cells && cells.length > 1) { // caneff: #847
            if (this.custom_colors_on) {
                let cc = this.get_customcolor();
                let cc_idx = this[this.mode.qa][arr].length - 1;
                if (!cc || tinycolor.equals(cc, CustomColor.default_special_style_color(arr))) {
                    delete this[this.mode.qa + "_col"][arr][cc_idx];
                } else {
                    this[this.mode.qa + "_col"][arr][cc_idx] = cc;
                }
            }
        }
        this.redraw();
    }

    re_specialup(num, arr) {
        if (this.special_edit && this.special_edit.pending) { // caneff: a bulb press that never moved is a click: clear as before (#867)
            this.special_edit = null;
            this.record(arr, -1);
            this[this.mode.qa][arr].push([this.last]);
            this.record_replay(arr, -1);
        }
        if (this.special_edit) { // caneff: #847
            return;
        }
        if (this[this.mode.qa][arr].slice(-1)[0] && this[this.mode.qa][arr].slice(-1)[0].length === 1) {
            //*********SPECIAL CASE of EMPTY STARTS HERE***************
            // If the mouse was released back on the starting cell, basically no thermo then remove the custom color entry as well.
            // This accounts for the case when user dragged the thermo but came back to starting point.
            if (this.custom_colors_on && this[this.mode.qa + "_col"][arr][this[this.mode.qa][arr].length - 1]) {
                this[this.mode.qa + "_col"][arr].pop();
            }
            if (this.mode.qa === "pu_q") {
                this.pu_q.command_undo.pop();
                this.pu_q_col.command_undo.pop();
            } else if (this.mode.qa === "pu_a") {
                this.pu_a.command_undo.pop();
                this.pu_a_col.command_undo.pop();
            }
            //*********SPECIAL CASE of EMPTY ENDS HERE***************
            this[this.mode.qa][arr].pop();
            for (var i = this[this.mode.qa][arr].length - 1; i >= 0; i--) {
                if (this[this.mode.qa][arr][i] && this[this.mode.qa][arr][i][0] === num) {
                    this.record(arr, i);
                    this[this.mode.qa][arr][i] = [];
                    if (this.custom_colors_on) {
                        this[this.mode.qa + "_col"][arr][i] = [];
                    }
                    this.record_replay(arr, i);
                    break;
                }
            }
        }
    }

    re_polygonmove(num) {
        var arr = "polygon";
        this.freelinecircle_g[1] = num;
        if (this.drawing) {
            this[this.mode.qa][arr].slice(-1)[0][this[this.mode.qa][arr].slice(-1)[0].length - 1] = num;
            if (this.custom_colors_on) {
                let cc = this.get_customcolor();
                let cc_idx = this[this.mode.qa][arr].length - 1;
                if (!cc || tinycolor.equals(cc, CustomColor.default_special_style_color(arr))) {
                    delete this[this.mode.qa + "_col"][arr][cc_idx];
                } else {
                    this[this.mode.qa + "_col"][arr][cc_idx] = cc;
                }
            }
        }
        this.redraw();
    }

    re_polygondown(num) {
        var arr = "polygon";
        if (!this.drawing) {
            this.drawing = true;
            this.record(arr, -1);
            this[this.mode.qa][arr].push([num, num]);
            this.record_replay(arr, -1);
        } else if (this.drawing) {
            if (num != this[this.mode.qa][arr].slice(-1)[0][0] && num != this[this.mode.qa][arr].slice(-1)[0][this[this.mode.qa][arr].slice(-1)[0].length - 2]) {
                this[this.mode.qa][arr].slice(-1)[0].push(num);
            } else {
                this[this.mode.qa][arr].slice(-1)[0].pop();
                this.drawing = false;
            }
        }
        this.redraw();
    }

    //////////////////////////
    // board
    //////////////////////////

    mouse_board(x, y, num) {
        if (this.mouse_mode === "down_left") {
            this.drawing = true;
            this.re_board(num);
        } else if (this.mouse_mode === "move") {
            this.re_boardmove(num);
            this.last = num;
        } else if (this.mouse_mode === "up") {
            this.drawing = false;
            this.last = -1;
        } else if (this.mouse_mode === "out") {
            this.drawing = false;
            this.last = -1;
        }
    }

    re_board(num) {
        var index = this.centerlist.indexOf(num);
        if (index === -1) {
            this.centerlist.push(num);
            this.drawing_mode = 1;
        } else {
            let status = this.check_last_cell();
            if (!status) {
                this.centerlist.splice(index, 1);
                this.drawing_mode = 0;
            } else {
                this.drawing = false;
                this.last = -1
            }
        }
        this.make_frameline();
        this.redraw();
    }

    check_last_cell() {
        if (this.centerlist.length == 1) {
            infoMsg('Box mode cannot take out the last cell.'); // caneff: Penpa+'s message names controls the Setter page has not (#953)
            return true;
        } else {
            return false;
        }
    }

    re_boardmove(num) {
        if (this.drawing && this.last != num) {
            var index = this.centerlist.indexOf(num);
            if (this.drawing_mode === 1 && index === -1) {
                this.centerlist.push(num);
            } else if (this.drawing_mode === 0 && index != -1) {
                let status = this.check_last_cell();
                if (!status) {
                    this.centerlist.splice(index, 1);
                }
            }
            this.make_frameline();
            this.redraw();
        }
    }

    //////////////////////////
    // move
    //////////////////////////

    mouse_move(x, y, num) {
        if (this.mouse_mode === "down_left") {
            this.re_movedown(num);
        } else if (this.mouse_mode === "move") {
            if (this.drawing) {
                this.re_movemove(num); // redraws if the item moved (#988)
            }
        } else if (this.mouse_mode === "up") {
            if (this.last != -1) {
                this.record("move", [this.start_point, num]);
                this.drawing = false;
                this.start_point = {};
                this.last = -1;
                this.record_replay("move", [this.start_point, num]);
                this.redraw(); // the record changes what Undo and Redo offer
            }
        } else if (this.mouse_mode === "out") {
            if (this.drawing) {
                this.record("move", [this.start_point, this.last]);
                this.drawing = false;
                this.start_point = {};
                this.last = -1;
                this.record_replay("move", [this.start_point, num]);
                this.redraw();
            }
        }
    }

    re_movedown(num) {
        var array_list = {};
        if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === "1") {
            array_list = ["number", "symbol"];
        } else if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === "2") {
            array_list = ["number"];
        } else if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === "3") {
            array_list = ["symbol"];
        }

        for (var array of array_list) {
            if (this[this.mode.qa][array][num]) {
                this.drawing = true;
                this.start_point[array] = num;
                this.last = num;
                this.cursol = num;
            }
        }
    }

    re_movemove(num) {
        var array_list;
        var array_list_record = [];
        var flag = 1;

        this.cursol = num;

        if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === "1") {
            array_list = ["number", "symbol"];
        } else if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === "2") {
            array_list = ["number"];
        } else if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === "3") {
            array_list = ["symbol"];
        }
        for (var array in this.start_point) {
            if (this[this.mode.qa][array][num]) {
                flag = 0;
            }
        }
        if (flag === 1) {
            for (var array of array_list) {
                if (!this.start_point[array] && this[this.mode.qa][array][this.cursol]) {
                    this.start_point[array] = this.cursol;
                }
            }
            for (var array in this.start_point) {
                if (this[this.mode.qa][array][this.last]) {
                    this[this.mode.qa][array][this.cursol] = this[this.mode.qa][array][this.last];
                    delete this[this.mode.qa][array][this.last];
                }
            }
            this.last = this.cursol;
            this.redraw();
        }
    }

    //////////////////////////
    // combi nation
    //////////////////////////

    mouse_combi(x, y, num) {
        switch (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0]) {
            case "linex":
            case "edgex":
            case "linedir":
                if (this.mouse_click === 2 || this.ondown_key === "touchstart") {
                    num = this.coord_p_edgex(x, y, 0.3);
                } else {
                    num = this.coord_p_edgex(x, y, 0.01);
                }
                break;
            case "edgexoi":
            case "tents":
                if (this.mouse_click === 2 || this.ondown_key === "touchstart") {
                    num = this.coord_p_edgex(x, y, 0.3);
                } else {
                    num = this.coord_p_edgex(x, y, 0.01);
                }
                break;
        }
        if (this.mouse_mode === "down_left") {
            switch (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0]) {
                case "blpo":
                    this.re_combi_blpo(num);
                    break;
                case "blwh":
                    this.re_combi_blwh(num);
                    break;
                case "shaka":
                    this.re_combi_shaka(x, y, num);
                    break;
                case "linex":
                    if (this.ondown_key === "touchstart") {
                        this.re_combi_cross_downright(num);
                    } else {
                        this.re_combi_linex(num);
                    }
                    break;
                case "linedir":
                    if (this.ondown_key === "touchstart") {
                        this.re_combi_linedir_downright(x, y, num);
                    } else {
                        this.re_combi_linedir(num);
                    }
                    break;
                case "lineox":
                    this.re_combi_lineox(num);
                    break;
                case "edgex":
                    if (this.ondown_key === "touchstart") {
                        this.re_combi_cross_downright(num, "lineE");
                    } else {
                        this.re_combi_edgex(num);
                    }
                    break;
                case "edgexoi":
                    if (this.ondown_key === "touchstart") {
                        this.re_combi_cross_downright(num, "lineE");
                    } else {
                        this.re_combi_edgexoi(num);
                    }
                    break;
                case "yajilin":
                    this.re_combi_yajilin(num);
                    break;
                case "hashi":
                    this.re_combi_hashi(num);
                    break;
                case "rassisillai":
                    this.re_combi_rassisillai(num);
                    break;
                case "edgesub":
                    this.re_combi_edgesub(num);
                    break;
                case "battleship":
                    this.re_combi_battleship(x, y, num);
                    break;
                case "star":
                    if (this.ondown_key === "mousedown") { // do only star when on laptop
                        this.re_combi_star_reduced(num);
                    } else {
                        if (this.starbattle_dots === STAR_DOTS_DISABLED) {
                            num = this.coord_p_edgex_star(x, y, 0);
                        } else if (this.starbattle_dots === STAR_DOTS_LOW) {
                            num = this.coord_p_edgex_star(x, y, 0.2);
                        }
                        this.re_combi_star(num); // Behave as normal when ipad and phone
                    }
                    break;
                case "tents":
                    if (this.ondown_key === "touchstart") {
                        this.re_combi_cross_downright(num);
                    } else {
                        this.re_combi_tents(num);
                    }
                    break;
                case "magnets":
                    this.re_combi_magnets(num);
                    break;
                case "mines":
                    if (this.ondown_key === "mousedown") { // do only mine when on laptop
                        this.re_combi_mines_reduced(num);
                    } else {
                        this.re_combi_mines(num); // Behave as normal when ipad and phone
                    }
                    break;
                case "doublemines":
                    if (this.ondown_key === "mousedown") { // do only mine when on laptop
                        this.re_combi_doublemines_reduced(num);
                    } else {
                        this.re_combi_doublemines(num); // Behave as normal when ipad and phone
                    }
                    break;
                case "akari":
                    this.re_combi_akari(num);
                    break;
                case "arrowS":
                    this.re_combi_arrowS(x, y, num);
                    break;
                case "numfl":
                    this.re_combi_numfl(x, y, num);
                    break;
                case "alfl":
                    this.re_combi_alfl(x, y, num);
                    break;
            }
        } else if (this.mouse_mode === "down_right") {
            switch (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0]) {
                case "blpo":
                    this.re_combi_blpo_downright(num);
                    break;
                case "blwh":
                    this.re_combi_blwh_downright(num);
                    break;
                case "linex":
                    this.re_combi_cross_downright(num);
                    break;
                case "linedir":
                    this.re_combi_linedir_downright(x, y, num);
                    break;
                case "lineox":
                    this.re_combi_lineox(num);
                    break;
                case "edgex":
                case "edgexoi":
                    this.re_combi_cross_downright(num, "lineE");
                    break;
                case "tents":
                    this.re_combi_cross_downright(num);
                    break;
                case "yajilin":
                    this.re_combi_yajilin_downright(num);
                    break;
                case "hashi":
                    this.re_combi_hashi(num);
                    break;
                case "rassisillai":
                    this.re_combi_rassisillai_downright(num);
                    break;
                case "akari":
                    this.re_combi_akari_downright(num);
                    break;
                case "star":
                    if (this.starbattle_dots === STAR_DOTS_DISABLED) {
                        num = this.coord_p_edgex_star(x, y, 0);
                    } else if (this.starbattle_dots === STAR_DOTS_LOW) {
                        num = this.coord_p_edgex_star(x, y, 0.2);
                    }
                    this.re_combi_star_downright(num);
                    break;
                case "magnets":
                    this.re_combi_magnets_downright(num);
                    break;
                case "mines":
                case "doublemines":
                    this.re_combi_mines_downright(num);
                    break;
                case "battleship":
                    this.re_combi_battleship_downright(num);
                    break;
            }
        } else if (this.mouse_mode === "move") {
            switch (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0]) {
                case "blpo":
                    this.re_combi_blpo_move(num);
                    break;
                case "blwh":
                    this.re_combi_blwh_move(num);
                    break;
                case "shaka":
                    this.re_combi_shaka_move(x, y, num);
                    break;
                case "linex":
                    this.re_combi_linex_move(num);
                    break;
                case "linedir":
                    this.re_combi_linedir_move(x, y, num);
                    break;
                case "lineox":
                    this.re_combi_lineox_move(num);
                    break;
                case "edgex":
                    this.re_combi_edgex_move(num);
                    break;
                case "edgexoi":
                    this.re_combi_edgexoi_move(num);
                    break;
                case "yajilin":
                    this.re_combi_yajilin_move(num);
                    break;
                case "hashi":
                    this.re_combi_hashi_move(num);
                    break;
                case "rassisillai":
                    this.re_combi_rassisillai_move(num);
                    break;
                case "edgesub":
                    this.re_combi_edgesub_move(num);
                    break;
                case "battleship":
                    this.re_combi_battleship_move(x, y, num);
                    break;
                case "star":
                    this.re_combi_star_move(num);
                    break;
                case "tents":
                    this.re_combi_tents_move(num);
                    break;
                case "mines":
                case "doublemines":
                    this.re_combi_mines_move(num);
                    break;
                case "akari":
                    this.re_combi_akari_move(num);
                    break;
                case "arrowS":
                    this.re_combi_arrowS_move(x, y, num);
                    break;
                case "numfl":
                    this.re_combi_numfl_move(x, y, num);
                    break;
                case "alfl":
                    this.re_combi_alfl_move(x, y, num);
                    break;
            }
        } else if (this.mouse_mode === "up") {
            switch (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0]) {
                case "blpo":
                case "blwh":
                case "linex":
                case "star":
                case "mines":
                case "doublemines":
                case "magnets":
                    this.drawing_mode = -1;
                    break;
                case "linedir":
                    this.re_combi_linedir_up(x, y, num);
                    break;
                case "edgesub":
                    this.drawing_mode = -1;
                    this.drawing_move = -1;
                    this.last = -1;
                    break;
                case "lineox":
                    this.re_combi_lineox_up(num);
                    break;
                case "edgex":
                    this.re_combi_edgex_up(num);
                    break;
                case "edgexoi":
                    this.re_combi_edgexoi_up(num);
                    break;
                case "yajilin":
                    if (this.ondown_key === "mousedown") {
                        this.re_combi_yajilin_up_reduced(num); // moved the dot to right click
                    } else {
                        this.re_combi_yajilin_up(num); // on ipad/mobile behave as usual
                    }
                    break;
                case "hashi":
                    this.re_combi_hashi_up(num);
                    break;
                case "rassisillai":
                    if (this.ondown_key === "mousedown") {
                        this.re_combi_rassisillai_up_reduced(num); // moved the dot to right click
                    } else {
                        this.re_combi_rassisillai_up(num); // on ipad/mobile behave as usual
                    }
                    break;
                case "tents":
                    this.re_combi_tents_up(num);
                    break;
                case "akari":
                    if (this.ondown_key === "mousedown") {
                        this.re_combi_akari_up_reduced(num); // moved the dot to right click
                    } else {
                        this.re_combi_akari_up(num); // on ipad/mobile behave as usual
                    }
                    break;
                case "shaka":
                    this.re_combi_shaka_up(num);
                    break;
                case "arrowS":
                    this.re_combi_arrowS_up(num);
                    break;
                case "battleship":
                    this.re_combi_battleship_up(x, y, num);
                    break;
                case "numfl":
                    this.re_combi_numfl_up(num);
                    break;
                case "alfl":
                    this.re_combi_alfl_up(num);
                    break;
            }
        } else if (this.mouse_mode === "out") {
            this.drawing = false;
            this.drawing_mode = -1;
            this.last = -1;
        }
    }

    re_combi_blpo(num) {
        if (!this[this.mode.qa].surface[num] && !this[this.mode.qa].symbol[num]) {
            this.set_surface(num, 1, undefined);
            this.drawing_mode = 1;
        } else if (this[this.mode.qa].surface[num] === 1) {
            this.remove_surface(num);
            this.set_value("symbol", num, [8, "ox_B", 2]);
            this.drawing_mode = 2;
        } else if (this[this.mode.qa].symbol[num][0] === 8) {
            this.remove_value("symbol", num);
            this.drawing_mode = 0;
        }
        this.redraw();
    }

    re_combi_blpo_downright(num) {
        if (!this[this.mode.qa].surface[num] && !this[this.mode.qa].symbol[num]) {
            this.set_value("symbol", num, [8, "ox_B", 2]);
            this.drawing_mode = 2;
        } else if (this[this.mode.qa].surface[num] === 1) {
            this.remove_surface(num);
            this.drawing_mode = 0;
        } else if (this[this.mode.qa].symbol[num] && this[this.mode.qa].symbol[num][0] === 8) {
            this.remove_value("symbol", num);
            this.set_surface(num, 1, undefined);
            this.drawing_mode = 1;
        }
        this.redraw();
    }

    re_combi_blpo_move(num) {
        if (num != this.last) {
            if (this.drawing_mode === 1) {
                if (this[this.mode.qa].symbol[num])
                    this.remove_value("symbol", num);
                this.set_surface(num, 1, undefined);
            } else if (this.drawing_mode === 2) {
                if (this[this.mode.qa].surface[num])
                    this.remove_surface(num);
                this.set_value("symbol", num, [8, "ox_B", 2]);
            } else if (this.drawing_mode === 0) {
                if (this[this.mode.qa].surface[num])
                    this.remove_surface(num);
                if (this[this.mode.qa].symbol[num])
                    this.remove_value("symbol", num);
            }
            this.last = num;
        }
        this.redraw();
    }

    re_combi_blwh(num) {
        if ((this.mode.qa === "pu_q") || (this.mode.qa === "pu_a" && !this["pu_q"].symbol[num])) {
            if (!this[this.mode.qa].symbol[num]) {
                this.record("symbol", num);
                this[this.mode.qa].symbol[num] = [1, "circle_M", 2];
                this.record_replay("symbol", num);
                this.drawing_mode = 1;
            } else if (this[this.mode.qa].symbol[num][0] === 1) {
                this.record("symbol", num);
                this[this.mode.qa].symbol[num] = [2, "circle_M", 2];
                this.record_replay("symbol", num);
                this.drawing_mode = 2;
            } else if (this[this.mode.qa].symbol[num][0] === 2) {
                this.record("symbol", num);
                delete this[this.mode.qa].symbol[num];
                this.record_replay("symbol", num);
                this.drawing_mode = 0;
            }
            this.redraw();
        }
    }

    re_combi_blwh_downright(num) {
        if ((this.mode.qa === "pu_q") || (this.mode.qa === "pu_a" && !this["pu_q"].symbol[num])) {
            if (!this[this.mode.qa].symbol[num]) {
                this.record("symbol", num);
                this[this.mode.qa].symbol[num] = [2, "circle_M", 2];
                this.record_replay("symbol", num);
                this.drawing_mode = 2;
            } else if (this[this.mode.qa].symbol[num][0] === 2) {
                this.record("symbol", num);
                this[this.mode.qa].symbol[num] = [1, "circle_M", 2];
                this.record_replay("symbol", num);
                this.drawing_mode = 1;
            } else if (this[this.mode.qa].symbol[num][0] === 1) {
                this.record("symbol", num);
                delete this[this.mode.qa].symbol[num];
                this.record_replay("symbol", num);
                this.drawing_mode = 0;
            }
            this.redraw();
        }
    }

    re_combi_blwh_move(num) {
        if ((this.mode.qa === "pu_q") || (this.mode.qa === "pu_a" && !this["pu_q"].symbol[num])) {
            if (this.drawing_mode === 1) {
                this.record("symbol", num);
                this[this.mode.qa].symbol[num] = [1, "circle_M", 2];
                this.record_replay("symbol", num);
            } else if (this.drawing_mode === 2) {
                this.record("symbol", num);
                this[this.mode.qa].symbol[num] = [2, "circle_M", 2];
                this.record_replay("symbol", num);
            } else if (this.drawing_mode === 0) {
                if (this[this.mode.qa].symbol[num]) {
                    this.record("symbol", num);
                    delete this[this.mode.qa].symbol[num];
                    this.record_replay("symbol", num);
                }
            }
            this.redraw();
        }
    }

    re_combi_shaka(x, y, num) {
        if (this.types[0].indexOf(this.point[num].type) !== -1) {
            this.last = num;
            this.lastx = x;
            this.lasty = y;
            this.drawing_mode = 1;
        }
    }

    re_combi_shaka_move(x, y, num) {
        var arrowdirection;
        if (this.drawing_mode === 1) {
            if ((x - this.lastx) ** 2 + (y - this.lasty) ** 2 > (0.3 * this.size) ** 2) {
                arrowdirection = this.direction_arrow4(x, y, this.lastx, this.lasty);
            } else {
                return;
            }
            this.record("symbol", this.last);
            if (this[this.mode.qa].symbol[this.last] && this[this.mode.qa].symbol[this.last][0] === arrowdirection && this[this.mode.qa].symbol[this.last][1] === "tri") {
                delete this[this.mode.qa].symbol[this.last];
            } else {
                this[this.mode.qa].symbol[this.last] = [arrowdirection, "tri", 1];
            }
            this.record_replay("symbol", this.last);
            this.drawing_mode = -1;
            this.last = -1;
            this.redraw();
        }
    }

    re_combi_shaka_up(num) {
        if (this.types[0].indexOf(this.point[num].type) !== -1 && this.last === num) {
            if (!this[this.mode.qa].symbol[num] || (this[this.mode.qa].symbol[num] && this[this.mode.qa].symbol[num][1] === "tri")) {
                this.record("symbol", num);
                this[this.mode.qa].symbol[num] = [8, "ox_B", 2];
                this.record_replay("symbol", num);
            } else if (this[this.mode.qa].symbol[num] && this[this.mode.qa].symbol[num][0] === 8) {
                this.record("symbol", num);
                delete this[this.mode.qa].symbol[num];
                this.record_replay("symbol", num);
            }
            this.redraw();
        }
        this.drawing_mode = -1;
        this.last = -1;
    }

    re_combi_linex(num) {
        this.drawing_mode = 100;
        this.first = num;
        this.last = num;
        this.redraw();
    }

    re_combi_linex_move(num) {
        if (this.drawing_mode != -1 &&
            this.mouse_click !== 2 &&
            this.types[0].indexOf(this.point[num].type) !== -1) {
            let line_style = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][1];
            var array;
            if (this.point[num].adjacent.indexOf(parseInt(this.last)) != -1) {
                array = "line";
                var key = (Math.min(num, this.last)).toString() + "," + (Math.max(num, this.last)).toString();
                this.re_line(array, key, line_style);
            }
            this.last = num;
            this.redraw();
        } else if ((this.types[2].indexOf(this.point[num].type) !== -1) && (this.ondown_key === "mousedown")) {
            if (this.drawing_mode == 52) {
                if (!this[this.mode.qa].line[num]) { // Insert cross
                    this.record("line", num);
                    this[this.mode.qa].line[num] = 98;
                    this.record_replay("line", num);
                }
            } else if (this.drawing_mode == 50) {
                if (this[this.mode.qa].line[num] === 98) { // Remove Cross
                    this.record("line", num);
                    delete this[this.mode.qa].line[num];
                    this.record_replay("line", num);
                }
            }
            this.redraw();
        }
    }

    re_combi_lineox(num) {
        this.drawing_mode = 100;
        this.first = num;
        this.last = num;
    }

    re_combi_lineox_move(num) {
        if (this.drawing_mode != -1 && this.types[0].indexOf(this.point[num].type) !== -1) {
            let line_style = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][1];
            var array;
            if (this.point[num].adjacent.indexOf(parseInt(this.last)) != -1) {
                array = "line";
                var key = (Math.min(num, this.last)).toString() + "," + (Math.max(num, this.last)).toString();
                this.re_line(array, key, line_style);

                // To track if user is drawing line or just placing symbols
                this.linedrawing = true;
            }
            this.last = num;
            this.redraw();
        }
    }

    re_combi_lineox_up(num) {
        let firstsymbol = [1, "ox_E", 2];
        let secondsymbol = [4, "ox_E", 2];

        // If its right click up event then reverse the order of symbols
        if (this.mouse_click_last === 2) {
            firstsymbol = [4, "ox_E", 2];
            secondsymbol = [1, "ox_E", 2];
        }

        if (this.types[0].indexOf(this.point[num].type) !== -1 && this.last === num && this.first === num && !this.linedrawing) {
            if (!this[this.mode.qa].symbol[num]) {
                this.record("symbol", num);
                this[this.mode.qa].symbol[num] = firstsymbol;
                this.record_replay("symbol", num);
            } else if (this[this.mode.qa].symbol[num][0] === firstsymbol[0]) {
                this.record("symbol", num);
                this[this.mode.qa].symbol[num] = secondsymbol;
                this.record_replay("symbol", num);
            } else {
                this.record("symbol", num);
                delete this[this.mode.qa].symbol[num];
                this.record_replay("symbol", num);
            }
        }
        this.drawing_mode = -1;
        this.linedrawing = false;
        this.first = -1;
        this.last = -1;
        this.redraw();
    }

    re_combi_linedir(num) {
        this.drawing_mode = 100;
        this.first = num;
        this.last = num;
    }

    re_combi_linedir_get_arrow_side(num, dir, to) {
        if (!this.grid_is_square()) return [this.re_combi_linedir_arrow_toward(num, to), this.re_combi_linedir_edge_between(num, to)]; // caneff: hex and tri, by angle (#721)
        // up down left right
        const dirs = [
            [6, "inequality", 2],
            [8, "inequality", 2],
            [5, "inequality", 2],
            [7, "inequality", 2]
        ];

        // neighbor - up down left right
        let side = this.point[num].neighbor[dir];
        let arrowdir = dirs[dir];
        return [arrowdir, side];
    }

    // caneff: Line + direction marks on hex and triangle grids (#721). `inequality` 1-6 are arrowheads 60 degrees apart, number n
    // with its tip at (n - 1) * 60 + 180 degrees on a hex grid and + 210 on a triangle one (draw_inequality in class_hex.js and
    // class_tri.js), turned by rotate_theta when drawn. The points are already turned and mirrored, so the step's angle on the
    // screen goes back through rotate_theta's steps in reverse before the nearest arrowhead is chosen: it is then drawn
    // pointing the way of the step, on a rotated or flipped board too.
    re_combi_linedir_arrow_toward(from, to) {
        let angle = Math.atan2(this.point[to].y - this.point[from].y, this.point[to].x - this.point[from].x) * 180 / Math.PI;
        if (this.reflect[1] === -1) angle = (360 - angle + 360) % 360;
        if (this.reflect[0] === -1) angle = (180 - angle + 360) % 360;
        angle -= this.theta;
        const zero = this.gridtype === "tri" ? 210 : 180;
        return [(((Math.round((angle - zero) / 60) % 6) + 6) % 6) + 1, "inequality", 2];
    }

    // caneff: whether a hex or triangle grid's point is one of the edges (types 2-4) a cell has, which carry the marks (#721)
    re_combi_linedir_is_edge(num) {
        return this.point[num].type >= 2 && this.point[num].type <= 4;
    }

    // caneff: the edge two neighbouring cells share: one of a's edges that lists b among its two cells
    re_combi_linedir_edge_between(a, b) {
        return this.point[a].neighbor.find((edge) => this.point[edge].neighbor.includes(b));
    }

    // caneff: an edge's two arrowheads, one way across it and the other, from its first cell to its second and back
    re_combi_linedir_edge_arrows(edge) {
        const [a, b] = this.point[edge].neighbor;
        return [this.re_combi_linedir_arrow_toward(a, b), this.re_combi_linedir_arrow_toward(b, a)];
    }

    // caneff: a right-drag from a cell centre ends at the edge of the cell that lies nearest the drag's direction; [arrowhead, edge]
    re_combi_linedir_toward_drag(cell, dx, dy) {
        const from = this.point[cell];
        // the edge's direction from the centre, as a share of the drag (the drag's own length is the same for every edge)
        const alignment = (edge) => ((this.point[edge].x - from.x) * dx + (this.point[edge].y - from.y) * dy) / Math.hypot(this.point[edge].x - from.x, this.point[edge].y - from.y);
        const edge = this.point[cell].neighbor.reduce((best, e) => (alignment(e) > alignment(best) ? e : best));
        return [this.re_combi_linedir_arrow_toward(cell, this.point[edge].neighbor.find((c) => c !== cell)), edge];
    }

    re_combi_linedir_make_arrow(num, dir) {
        let [arrowdir, side] = this.re_combi_linedir_get_arrow_side(num, dir);

        if (this.drawing_mode === 0) { // In delete mode
            if (this[this.mode.qa].line[side])
                this.remove_value("line", side);
            if (this[this.mode.qa].symbol[side])
                this.remove_value("symbol", side);
        } else if (!this[this.mode.qa].line[side] && !this[this.mode.qa].symbol[side]) { // Insert symbol
            this.record("symbol", side);
            this[this.mode.qa].symbol[side] = arrowdir;
            this.record_replay("symbol", side);
        } else if (this[this.mode.qa].line[side]) { // If cross, delete cross and insert symbol
            this.record("line", side);
            delete this[this.mode.qa].line[side];
            this.record_replay("line", side);
            this.record("symbol", side);
            this[this.mode.qa].symbol[side] = arrowdir;
            this.record_replay("symbol", side);
        } else if (this[this.mode.qa].symbol[side]) { // If symbol in wrong direction, update symbol
            if (this[this.mode.qa].symbol[side][0] !== arrowdir[0]) {
                this.record("symbol", side);
                this[this.mode.qa].symbol[side] = arrowdir;
                this.record_replay("symbol", side);
            }
        }
    }

    // caneff: a move after a right press on an edge (#768). The centre of a cell beside the edge turns it into a right drag
    // from the cell on the other side; a frame edge has none on the board there, so it never does. A move with no right
    // button down is a Ctrl + left drag (mouseevent turns its press into a right one), which steps the edge at once, as
    // upstream's press does (downright steps when mouse_mode is not down_right).
    re_combi_linedir_edge_pressed_move(num) {
        if (this.mouse_click !== 2) {
            this.re_combi_linedir_downright(0, 0, this.last);
            return;
        }
        const cells = this.point[this.last].neighbor;
        if (cells.includes(num) && cells.every((cell) => this.centerlist.includes(cell))) {
            this.last = cells.find((cell) => cell !== num);
            this.drawing_mode = 100;
        }
    }

    // caneff: a right-button drag through cell centres draws the line and its arrowheads in one stroke (#717). Upstream
    // dropped this for breaking touch (swaroopg92/penpa-edit#184): main.js sets mouse_click 2 during a move only for a held
    // right button, so a touch never comes here. It records under the press's undo group, which make_arrow does not, so
    // one undo takes back the stroke. Until a segment is drawn, drawing_mode stays 100 and this.last the pressed cell, so
    // a drag from a centre that reaches no neighbouring one still gets re_combi_linedir_up's one arrowhead.
    re_combi_linedir_right_drag(num) {
        const line_style = 3;
        if (this.mouse_click !== 2 || ![100, line_style, 0].includes(this.drawing_mode) || this.point[num].type !== 0) {
            return false;
        }
        // On a square grid pu.point[k].adjacent lists up, left, right, down and get_arrow_side takes up, down, left, right;
        // on a hex or tri grid it ignores the direction (#721)
        const step = this.last === -1 ? -1 : this.point[this.last].adjacent.indexOf(num);
        if (step === -1 && this.drawing_mode === 100) {
            return true;
        }
        if (step !== -1) {
            const qa = this[this.mode.qa];
            const key = this.line_key(num, this.last);
            const [arrow, side] = this.re_combi_linedir_get_arrow_side(this.last, [0, 2, 3, 1][step], num); // caneff: `num` is the cell the drag reached (#721)
            const has_line = qa.line[key] !== undefined;
            if (this.drawing_mode === 100) {
                const same_way = has_line && JSON.stringify(qa.symbol[side]) === JSON.stringify(arrow);
                this.drawing_mode = same_way ? 0 : line_style;
            }
            if (this.drawing_mode === 0) {
                if (has_line) this.remove_value("line", key, true);
                if (qa.line[side] !== undefined) this.remove_value("line", side);
                if (qa.symbol[side] !== undefined) this.remove_value("symbol", side);
            } else {
                if (!has_line) this.re_line("line", key, line_style, this.undoredo_counter);
                if (qa.line[side] !== undefined) this.remove_value("line", side); // an × gives way to the arrowhead
                if (JSON.stringify(qa.symbol[side]) !== JSON.stringify(arrow)) this.set_value("symbol", side, arrow);
            }
        }
        this.last = num;
        this.redraw();
        return true;
    }

    re_combi_linedir_move(x, y, num) {
        if (this.drawing_mode === LINEDIR_EDGE_PRESSED) this.re_combi_linedir_edge_pressed_move(num); // caneff: a right press on an edge is still undecided between a click and a stroke (#768)
        if (this.re_combi_linedir_right_drag(num)) return; // caneff: a right-button drag through cell centres (#717)
        let leftdir = [5, "inequality", 2];
        let rightdir = [7, "inequality", 2];
        let updir = [6, "inequality", 2];
        let downdir = [8, "inequality", 2];
        let horizontal = (this.point[num].type === 2);
        let vertical = (this.point[num].type === 3);
        let center = (this.point[num].type === 0);
        if (!this.grid_is_square()) horizontal = this.re_combi_linedir_is_edge(num); // caneff: every edge of a hex or tri cell (#721)
        let drawing_modes = [50, 52, 53, 54, 55, 56];

        if (this.drawing_mode != -1 &&
            this.mouse_click !== 2 &&
            center) {
            // Left click and drag or touchdown and drag
            let line_style = 3;
            let array;
            if (this.point[num].adjacent.indexOf(parseInt(this.last)) != -1) {
                array = "line";
                var key = (Math.min(num, this.last)).toString() + "," + (Math.max(num, this.last)).toString();
                this.re_line(array, key, line_style);
            }
            this.last = num;
            this.redraw();
        } else if ((horizontal || vertical) && (this.ondown_key === "mousedown")) {
            // Modes
            // 56 - insert cross
            // 55 - delete cross and Insert updir
            // 54 - delete updir and insert downdir
            // 53 - delete cross and insert leftdir
            // 52 - delete leftdir and insert rightdir
            // 50 - delete last symbol
            if (this.drawing_mode == 56) {
                if (!this[this.mode.qa].symbol[num] && !this[this.mode.qa].line[num]) { // Insert cross
                    this.record("line", num);
                    this[this.mode.qa].line[num] = 98;
                    this.record_replay("line", num);
                }
            } else if (this.drawing_mode == 50) {
                if (this[this.mode.qa].line[num] === 98) { // Remove Cross
                    this.record("line", num);
                    delete this[this.mode.qa].line[num];
                    this.record_replay("line", num);
                } else if (this[this.mode.qa].symbol[num]) { // Remove Symbol
                    this.record("symbol", num);
                    delete this[this.mode.qa].symbol[num];
                    this.record_replay("symbol", num);
                }
            }
            this.redraw();
        }
    }

    re_combi_linedir_downright(x, y, num) {
        // caneff: a right press on an edge may start a drag, so it does not step the edge; the release, or a Ctrl + left drag's first move, calls this again to step it. A touch arrives as down_left (#768)
        if (this.mouse_mode === "down_right" && this.re_combi_linedir_is_edge(num)) {
            this.drawing_mode = LINEDIR_EDGE_PRESSED;
            this.last = num;
            return;
        }
        let leftdir = [5, "inequality", 2];
        let rightdir = [7, "inequality", 2];
        let updir = [6, "inequality", 2];
        let downdir = [8, "inequality", 2];
        let horizontal = (this.point[num].type === 2);
        let vertical = (this.point[num].type === 3);
        if (!this.grid_is_square() && this.re_combi_linedir_is_edge(num)) [updir, downdir, horizontal, vertical] = [...this.re_combi_linedir_edge_arrows(num), true, false]; // caneff: every edge cycles its two arrowheads across it (#721)

        if (horizontal) {
            if (!this[this.mode.qa].line[num] && !this[this.mode.qa].symbol[num]) { // Insert cross
                this.record("line", num);
                this[this.mode.qa].line[num] = 98;
                this.record_replay("line", num);
                this.drawing_mode = 56;
            } else if (this[this.mode.qa].line[num] === 98) { // Remove Cross
                this.record("line", num);
                delete this[this.mode.qa].line[num];
                this.record_replay("line", num);
                this.record("symbol", num);
                this[this.mode.qa].symbol[num] = updir;
                this.record_replay("symbol", num);
                this.drawing_mode = 55;
            } else if (this[this.mode.qa].symbol[num][0] === updir[0]) { // symbol in other direction
                this.record("symbol", num);
                this[this.mode.qa].symbol[num] = downdir;
                this.record_replay("symbol", num);
                this.drawing_mode = 54;
            } else { // Remove symbol
                this.record("symbol", num);
                delete this[this.mode.qa].symbol[num];
                this.record_replay("symbol", num);
                this.drawing_mode = 50;
            }
        } else if (vertical) {
            if (!this[this.mode.qa].line[num] && !this[this.mode.qa].symbol[num]) { // Insert cross
                this.record("line", num);
                this[this.mode.qa].line[num] = 98;
                this.record_replay("line", num);
                this.drawing_mode = 56;
            } else if (this[this.mode.qa].line[num] === 98) { // Remove Cross
                this.record("line", num);
                delete this[this.mode.qa].line[num];
                this.record_replay("line", num);
                this.record("symbol", num);
                this[this.mode.qa].symbol[num] = leftdir;
                this.record_replay("symbol", num);
                this.drawing_mode = 53;
            } else if (this[this.mode.qa].symbol[num][0] === leftdir[0]) { // Symbol in other direction
                this.record("symbol", num);
                this[this.mode.qa].symbol[num] = rightdir;
                this.record_replay("symbol", num);
                this.drawing_mode = 52;
            } else { // Remove symbol
                this.record("symbol", num);
                delete this[this.mode.qa].symbol[num];
                this.record_replay("symbol", num);
                this.drawing_mode = 50;
            }
        } else {
            this.drawing_mode = 100;
            this.first = num;
            this.last = num;
            this.lastx = x;
            this.lasty = y;
        }
        this.redraw();
    }

    re_combi_linedir_up(x, y, num) {
        if (this.drawing_mode === LINEDIR_EDGE_PRESSED) this.re_combi_linedir_downright(x, y, this.last); // caneff: no stroke, so the click steps the edge; mouse_mode is "up" here (#768)
        // This feature is only for laptop
        // Right click drag from center of cell in the direction and will put a directed symbol on the edge
        if (this.drawing_mode == 100 &&
            this.mouse_click_last == 2 &&
            this.lastx != -1 &&
            this.lasty != -1) {
            let leftdir = [5, "inequality", 2];
            let rightdir = [7, "inequality", 2];
            let updir = [6, "inequality", 2];
            let downdir = [8, "inequality", 2];

            // for mouse right click drag/move
            let arrowdirection = -1;

            // get direction of the mouse drag/move
            if ((x - this.lastx) ** 2 + (y - this.lasty) ** 2 > (0.3 * this.size) ** 2) {
                arrowdirection = this.grid_is_square() ? this.direction_loop4(x, y, this.lastx, this.lasty) : 0; // caneff: direction_loop4 is the square grid's; 0 only says the drag was long enough, the hex or tri override below picks the edge (#721)
            }

            // 3 - right
            // 2 - left
            // 1 - down
            // 0 - up
            if (arrowdirection !== -1) {
                // neighbor - up down left right
                let side = this.point[this.last].neighbor[arrowdirection];
                let arrowdir;
                switch (arrowdirection) {
                    case 0:
                        arrowdir = updir;
                        break;
                    case 1:
                        arrowdir = downdir;
                        break;
                    case 2:
                        arrowdir = leftdir;
                        break;
                    case 3:
                        arrowdir = rightdir;
                        break;
                }
                if (!this.grid_is_square()) [arrowdir, side] = this.re_combi_linedir_toward_drag(this.last, x - this.lastx, y - this.lasty); // caneff: hex and tri, by angle (#721)
                if (!this[this.mode.qa].line[side] && !this[this.mode.qa].symbol[side]) { // Insert symbol
                    this.record("symbol", side);
                    this[this.mode.qa].symbol[side] = arrowdir;
                    this.record_replay("symbol", side);
                } else if (this[this.mode.qa].line[side]) { // If cross, delete cross and insert symbol
                    this.record("line", side);
                    delete this[this.mode.qa].line[side];
                    this.record_replay("line", side);
                    this.record("symbol", side);
                    this[this.mode.qa].symbol[side] = arrowdir;
                    this.record_replay("symbol", side);
                } else if (this[this.mode.qa].symbol[side]) { // If symbol in wrong direction, update symbol
                    if (this[this.mode.qa].symbol[side][0] !== arrowdir[0]) {
                        this.record("symbol", side);
                        this[this.mode.qa].symbol[side] = arrowdir;
                        this.record_replay("symbol", side);
                    } else {
                        this.record("symbol", side);
                        delete this[this.mode.qa].symbol[side];
                        this.record_replay("symbol", side);
                    }
                }
                this.redraw();
            }
        }
        this.drawing_mode = -1;
        this.last = -1;
        this.lastx = -1;
        this.lasty = -1;
    }

    re_combi_cross_downright(num, symboltype = "line") {
        if (this.point[num].type === 2 || this.point[num].type === 3 || this.point[num].type === 4) {
            if (symboltype === "line") {
                if (!this[this.mode.qa].line[num]) { // Insert cross
                    this.record(symboltype, num);
                    this[this.mode.qa].line[num] = 98;
                    this.record_replay(symboltype, num);
                    this.drawing_mode = 52;
                } else if (this[this.mode.qa].line[num] === 98) { // Remove Cross
                    this.record(symboltype, num);
                    delete this[this.mode.qa].line[num];
                    this.record_replay(symboltype, num);
                    this.drawing_mode = 50;
                }
            } else {
                // Ignore if edge already exist
                // Do this only for square grids for now
                if (this.grid_is_square()) {

                    let neighbor1 = this.point[num].neighbor[0];
                    let neighbor2 = this.point[num].neighbor[1];
                    let edge_num;
                    let corners = this.point[neighbor2].surround;

                    // If difference is 1 then its left and right else its top and bottom
                    if (Math.abs(neighbor1 - neighbor2) === 1) {
                        edge_num = corners[0].toString() + "," + corners[3].toString();
                    } else {
                        edge_num = corners[0].toString() + "," + corners[1].toString();
                    }

                    if (!this[this.mode.qa].lineE[num] && !this[this.mode.qa].lineE[edge_num]) { // Insert cross
                        this.record(symboltype, num);
                        this[this.mode.qa].lineE[num] = 98;
                        this.record_replay(symboltype, num);
                        this.drawing_mode = 52;
                    } else if (this[this.mode.qa].lineE[num] === 98) { // Remove Cross
                        this.record(symboltype, num);
                        delete this[this.mode.qa].lineE[num];
                        this.record_replay(symboltype, num);
                        this.drawing_mode = 50;
                    }
                } else {
                    if (!this[this.mode.qa].lineE[num]) { // Insert cross
                        this.record(symboltype, num);
                        this[this.mode.qa].lineE[num] = 98;
                        this.record_replay(symboltype, num);
                        this.drawing_mode = 52;
                    } else if (this[this.mode.qa].lineE[num] === 98) { // Remove Cross
                        this.record(symboltype, num);
                        delete this[this.mode.qa].lineE[num];
                        this.record_replay(symboltype, num);
                        this.drawing_mode = 50;
                    }
                }
            }
        } else {
            this.drawing_mode = 100;
            this.first = num;
            this.last = num;
        }
        this.redraw();
    }

    re_combi_edgexoi(num) {
        this.drawing_mode = 100;
        this.first = num;
        this.last = num;
        this.redraw();
    }

    re_combi_edgexoi_move(num) {
        if (this.drawing_mode != -1 && this.point[num].type === 1) {
            let line_style = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][1];
            var array;
            if (this.point[num].adjacent.indexOf(parseInt(this.last)) != -1) {
                array = "lineE";
                var key = (Math.min(num, this.last)).toString() + "," + (Math.max(num, this.last)).toString();
                this.re_line(array, key, line_style);
            }
            this.last = num;
            this.redraw();
        }
    }

    re_combi_edgexoi_up(num) {
        let firstcolor = 7;
        let secondcolor = this.secondcolor;

        // If its right click up event then reverse the order of colors
        if (this.mouse_click_last === 2) {
            firstcolor = this.secondcolor;
            secondcolor = 7;
        }

        if (this.point[num].type === 0 && this.last === num && this.first === num) {
            if (!this[this.mode.qa].surface[num]) {
                this.set_surface(num, firstcolor, undefined);
            } else if (this[this.mode.qa].surface[num] === firstcolor) {
                this.set_surface(num, secondcolor, undefined);
            } else {
                this.remove_surface(num);
            }
        }
        this.drawing_mode = -1;
        this.first = -1;
        this.last = -1;
        this.redraw();
    }

    re_combi_edgex(num) {
        this.drawing_mode = 100;
        this.first = num;
        this.last = num;
        this.redraw();
    }

    re_combi_edgex_move(num) {
        if (this.drawing_mode != -1 &&
            this.mouse_click != 2 &&
            this.point[num].type === 1) {
            let line_style = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][1];
            var array;
            if (this.point[num].adjacent.indexOf(parseInt(this.last)) != -1) {
                array = "lineE";
                var key = (Math.min(num, this.last)).toString() + "," + (Math.max(num, this.last)).toString();
                this.re_line(array, key, line_style);
            }
            this.last = num;
            this.redraw();
        } else if ((this.point[num].type === 2 || this.point[num].type === 3) && (this.ondown_key === "mousedown")) {
            if (this.gridtype === "square") {
                // Ignore if edge already exist
                // Do this only for square grids for now
                let neighbor1 = this.point[num].neighbor[0];
                let neighbor2 = this.point[num].neighbor[1];
                let edge_num;
                let corners = this.point[neighbor2].surround;

                // If difference is 1 then its left and right else its top and bottom
                if (Math.abs(neighbor1 - neighbor2) === 1) {
                    edge_num = corners[0].toString() + "," + corners[3].toString();
                } else {
                    edge_num = corners[0].toString() + "," + corners[1].toString();
                }

                if (this.drawing_mode == 52) {
                    if (!this[this.mode.qa].lineE[num] && !this[this.mode.qa].lineE[edge_num]) { // Insert cross
                        this.record("lineE", num);
                        this[this.mode.qa].lineE[num] = 98;
                        this.record_replay("lineE", num);
                    }
                } else if (this.drawing_mode == 50) {
                    if (this[this.mode.qa].lineE[num] === 98) { // Remove Cross
                        this.record("lineE", num);
                        delete this[this.mode.qa].lineE[num];
                        this.record_replay("lineE", num);
                    }
                }
            } else {
                if (this.drawing_mode == 52) {
                    if (!this[this.mode.qa].lineE[num]) { // Insert cross
                        this.record("lineE", num);
                        this[this.mode.qa].lineE[num] = 98;
                        this.record_replay("lineE", num);
                    }
                } else if (this.drawing_mode == 50) {
                    if (this[this.mode.qa].lineE[num] === 98) { // Remove Cross
                        this.record("lineE", num);
                        delete this[this.mode.qa].lineE[num];
                        this.record_replay("lineE", num);
                    }
                }
            }
            this.redraw();
        }
    }

    re_combi_edgex_up(num) {
        this.drawing_mode = -1;
        this.first = -1;
        this.last = -1;
        this.redraw();
    }

    re_combi_yajilin(num) {
        this.drawing_mode = 100;
        this.first = num;
        this.last = num;
        this.redraw();
    }

    re_combi_yajilin_move(num) {
        if (this.drawing_mode != -1 && this.point[num].type === 0) {
            if (this.drawing_mode === 5 && num != this.last) {
                if (!this[this.mode.qa].surface[num] && !this[this.mode.qa].symbol[num]) {
                    this.record("symbol", num);
                    this[this.mode.qa].symbol[num] = [8, "ox_B", 1];
                    this.record_replay("symbol", num);
                }
            } else if (this.drawing_mode === 6 && num != this.last) {
                if (this[this.mode.qa].symbol[num]) {
                    this.record("symbol", num);
                    delete this[this.mode.qa].symbol[num];
                    this.record_replay("symbol", num);
                }
            } else {
                let line_style = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][1];
                var array;
                if (this.point[num].adjacent.indexOf(parseInt(this.last)) != -1) {
                    array = "line";
                    var key = (Math.min(num, this.last)).toString() + "," + (Math.max(num, this.last)).toString();
                    this.re_line(array, key, line_style);
                    this.loop_counter = true; // to ignore cross feature when loop is drawn on mobile (to avoid accidental crosses)
                }
            }
            this.last = num;
            this.redraw();
        }
    }

    re_combi_yajilin_up(num) {
        if (this.point[num].type === 0 && this.last === num && this.first === num) {
            if (!this[this.mode.qa].surface[num] && !this[this.mode.qa].symbol[num]) {
                this.set_surface(num, 1, undefined);
            } else if (this[this.mode.qa].surface[num] === 1) {
                this.remove_surface(num);
                this.set_value("symbol", num, [8, "ox_B", 1]);
            } else {
                this.remove_value("symbol", num);
            }
        } else if (!this.loop_counter &&
            (this.point[num].type === 2 || this.point[num].type === 3 || this.point[num].type === 4)) {
            if (!this[this.mode.qa].line[num]) { // Insert cross
                this.set_value("line", num, 98);
            } else if (this[this.mode.qa].line[num] === 98) { // Remove Cross
                this.remove_value("line", num);
            }
        }
        this.drawing_mode = -1;
        this.first = -1;
        this.last = -1;
        this.loop_counter = false;
        this.redraw();
    }

    re_combi_yajilin_up_reduced(num) {
        if (this.point[num].type === 0 && this.last === num && this.first === num) {
            if (!this[this.mode.qa].surface[num] && !this[this.mode.qa].symbol[num]) {
                this.set_surface(num, 1, undefined);
            } else if (this[this.mode.qa].surface[num] === 1) {
                this.remove_surface(num);
            } else {
                this.remove_value("symbol", num);
                this.set_surface(num, 1, undefined);
            }
        }
        this.drawing_mode = -1;
        this.first = -1;
        this.last = -1;
        this.redraw();
    }

    re_combi_yajilin_downright(num) {
        if (this.point[num].type === 0) {
            if (!this[this.mode.qa].surface[num] && !this[this.mode.qa].symbol[num]) {
                this.set_value("symbol", num, [8, "ox_B", 1]);
                this.drawing_mode = 5; // placing dots
            } else if (this[this.mode.qa].surface[num] === 1) {
                this.remove_surface(num);
                this.set_value("symbol", num, [8, "ox_B", 1]);
                this.drawing_mode = 5; // placing dots
            } else {
                this.remove_value("symbol", num);
                this.drawing_mode = 6; // removing dots
            }
        } else if (this.point[num].type === 2 || this.point[num].type === 3 || this.point[num].type === 4) {
            if (!this[this.mode.qa].line[num]) { // Insert cross
                this.set_value("line", num, 98);
            } else if (this[this.mode.qa].line[num] === 98) { // Remove Cross
                this.remove_value("line", num);
            }
        }
        this.last = num;
    }

    re_combi_rassisillai(num) {
        this.drawing_mode = 100;
        this.first = num;
        this.last = num;
        this.redraw();
    }

    re_combi_rassisillai_move(num) {
        if (this.drawing_mode != -1 && this.point[num].type === 0) {
            if (this.drawing_mode === 5 && num != this.last) {
                if (!this[this.mode.qa].surface[num]) {
                    this.set_surface(num, 7, undefined);
                }
            } else if (this.drawing_mode === 6 && num != this.last) {
                if (this[this.mode.qa].surface[num]) {
                    this.remove_surface(num);
                }
            } else {
                let line_style = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][1];
                var array;
                if (this.point[num].adjacent.indexOf(parseInt(this.last)) != -1) {
                    array = "line";
                    var key = (Math.min(num, this.last)).toString() + "," + (Math.max(num, this.last)).toString();
                    this.re_line(array, key, line_style);
                }
            }
            this.last = num;
            this.redraw();
        }
    }

    re_combi_rassisillai_up(num) {
        if (this.point[num].type === 0 && this.last === num && this.first === num) {
            if (!this[this.mode.qa].surface[num] && !this[this.mode.qa].symbol[num]) {
                this.set_value("symbol", num, [1, "ox_G", 1]);
            } else if (this[this.mode.qa].symbol[num] && this[this.mode.qa].symbol[num][0] === 1) {
                this.remove_value("symbol", num);
                this.set_surface(num, 7, undefined);
            } else {
                this.remove_surface(num);
            }
        }
        this.drawing_mode = -1;
        this.first = -1;
        this.last = -1;
        this.redraw();
    }

    re_combi_rassisillai_up_reduced(num) {
        if (this.point[num].type === 0 && this.last === num && this.first === num) {
            if (!this[this.mode.qa].surface[num] && !this[this.mode.qa].symbol[num]) {
                this.set_value("symbol", num, [1, "ox_G", 1]);
            } else if (this[this.mode.qa].surface[num] === 7) {
                this.remove_surface(num);
                this.set_value("symbol", num, [1, "ox_G", 1]);
            } else {
                this.remove_value("symbol", num);
            }
        }
        this.drawing_mode = -1;
        this.first = -1;
        this.last = -1;
        this.redraw();
    }

    re_combi_rassisillai_downright(num) {
        if (this.point[num].type === 0) {
            if (!this[this.mode.qa].surface[num] && !this[this.mode.qa].symbol[num]) {
                this.set_surface(num, 7, undefined);
                this.drawing_mode = 5; // placing shaded yellow
            } else if (this[this.mode.qa].symbol[num] && this[this.mode.qa].symbol[num][0] === 1) {
                this.remove_value("symbol", num);
                this.set_surface(num, 7, undefined);
                this.drawing_mode = 5; // placing shaded yellow
            } else {
                this.remove_surface(num);
                this.drawing_mode = 6; // removing shaded yellow
            }
        }
        this.last = num;
    }

    re_combi_akari(num) {
        this.drawing_mode = 100;
        this.first = num;
        this.last = num;
        this.redraw();
    }

    re_combi_akari_move(num) {
        if (this.drawing_mode != -1 && this.point[num].type === 0) {
            if (this.drawing_mode === 5 && num != this.last) {
                if (!this[this.mode.qa].symbol[num]) {
                    this.record("symbol", num);
                    this[this.mode.qa].symbol[num] = [8, "ox_B", 1];
                    this.record_replay("symbol", num);
                }
            } else if (this.drawing_mode === 6 && num != this.last) {
                if (this[this.mode.qa].symbol[num]) {
                    this.record("symbol", num);
                    delete this[this.mode.qa].symbol[num];
                    this.record_replay("symbol", num);
                }
            } else {
                var line_style = 12;
                var array;
                if (this.point[num].adjacent.indexOf(parseInt(this.last)) != -1) {
                    array = "line";
                    var key = (Math.min(num, this.last)).toString() + "," + (Math.max(num, this.last)).toString();
                    this.re_line(array, key, line_style);
                    this.loop_counter = true; // to ignore cross feature when loop is drawn on mobile (to avoid accidental crosses)
                }
            }
            this.last = num;
            this.redraw();
        }
    }

    re_combi_akari_up(num) {
        if (this.point[num].type === 0 && this.last === num && this.first === num) {
            if (!this[this.mode.qa].symbol[num]) {
                this.record("symbol", num);
                this[this.mode.qa].symbol[num] = [3, "sun_moon", 2];
                this.record_replay("symbol", num);
            } else if (this[this.mode.qa].symbol[num][0] === 3) { // bulb is present then delete and place a dot
                this.record("symbol", num);
                delete this[this.mode.qa].symbol[num];
                this.record_replay("symbol", num);
                this.record("symbol", num);
                this[this.mode.qa].symbol[num] = [8, "ox_B", 1];
                this.record_replay("symbol", num);
            } else {
                this.record("symbol", num);
                delete this[this.mode.qa].symbol[num];
                this.record_replay("symbol", num);
            }
        } else if (!this.loop_counter &&
            (this.point[num].type === 2 || this.point[num].type === 3 || this.point[num].type === 4)) {
            if (!this[this.mode.qa].line[num]) { // Insert cross
                this.record('line', num);
                this[this.mode.qa].line[num] = 98;
                this.record_replay('line', num);
            } else if (this[this.mode.qa].line[num] === 98) { // Remove Cross
                this.record('line', num);
                delete this[this.mode.qa].line[num];
                this.record_replay('line', num);
            }
        }
        this.drawing_mode = -1;
        this.first = -1;
        this.last = -1;
        this.loop_counter = false;
        this.redraw();
    }

    re_combi_akari_up_reduced(num) {
        if (this.point[num].type === 0 && this.last === num && this.first === num) {
            if (!this[this.mode.qa].symbol[num]) {
                this.record("symbol", num);
                this[this.mode.qa].symbol[num] = [3, "sun_moon", 2];
                this.record_replay("symbol", num);
            } else if (this[this.mode.qa].symbol[num][0] === 3) { // bulb is present then delete and place a dot
                this.record("symbol", num);
                delete this[this.mode.qa].symbol[num];
                this.record_replay("symbol", num);
            } else {
                this.record("symbol", num);
                delete this[this.mode.qa].symbol[num];
                this.record_replay("symbol", num);
                this.record("symbol", num);
                this[this.mode.qa].symbol[num] = [3, "sun_moon", 2];
                this.record_replay("symbol", num);
            }
        }
        this.drawing_mode = -1;
        this.first = -1;
        this.last = -1;
        this.redraw();
    }

    re_combi_akari_downright(num) {
        if (this.point[num].type === 0) {
            if (!this[this.mode.qa].symbol[num]) {
                this.record("symbol", num);
                this[this.mode.qa].symbol[num] = [8, "ox_B", 1];
                this.record_replay("symbol", num);
                this.drawing_mode = 5; // placing dots
            } else if (this[this.mode.qa].symbol[num][0] === 3) { // bulb is present then delete and place a dot
                this.record("symbol", num);
                delete this[this.mode.qa].symbol[num];
                this.record_replay("symbol", num);
                this.record("symbol", num);
                this[this.mode.qa].symbol[num] = [8, "ox_B", 1];
                this.record_replay("symbol", num);
                this.drawing_mode = 5; // placing dots
            } else {
                this.record("symbol", num);
                delete this[this.mode.qa].symbol[num];
                this.record_replay("symbol", num);
                this.drawing_mode = 6; // removing dots
            }
        } else if (this.point[num].type === 2 || this.point[num].type === 3 || this.point[num].type === 4) {
            if (!this[this.mode.qa].line[num]) { // Insert cross
                this.record('line', num);
                this[this.mode.qa].line[num] = 98;
                this.record_replay('line', num);
            } else if (this[this.mode.qa].line[num] === 98) { // Remove Cross
                this.record('line', num);
                delete this[this.mode.qa].line[num];
                this.record_replay('line', num);
            }
        }
        this.last = num;
    }

    re_combi_hashi(num) {
        this.drawing_mode = 100;
        this.first = num;
        this.last = num;
    }

    re_combi_hashi_move(num) {
        if (this.drawing_mode != -1 && this.point[num].type === 0) {
            var line_style;
            var array;
            if (this.point[num].adjacent.indexOf(parseInt(this.last)) != -1) {
                array = "line";
                var key = (Math.min(num, this.last)).toString() + "," + (Math.max(num, this.last)).toString();
                if (!this[this.mode.qa][array][key]) {
                    line_style = 3;
                } else if (this[this.mode.qa][array][key] === 3 || this[this.mode.qa][array][key] === 30) {
                    line_style = 30;
                } else {
                    line_style = 3;
                }
                this.re_line(array, key, line_style);
            }
            this.last = num;
            this.redraw();
        }
    }

    re_combi_hashi_up(num) {
        if (this.point[num].type === 0 && this.last === num && this.first === num) {
            if (!this[this.mode.qa].symbol[num]) {
                this.record("symbol", num);
                this[this.mode.qa].symbol[num] = [4, "ox_G", 2];
                this.record_replay("symbol", num);
            } else if (this[this.mode.qa].symbol[num][0] === 4) {
                this.record("symbol", num);
                delete this[this.mode.qa].symbol[num];
                this.record_replay("symbol", num);
            }
        }
        this.drawing_mode = -1;
        this.first = -1;
        this.last = -1;
        this.redraw();
    }

    re_combi_edgesub(num) {
        if (this.point[num].type === 0) {
            this.drawing_mode = 100;
            this.drawing_move = 0;
            this.last = num;
        } else if (this.point[num].type === 1) {
            this.drawing_mode = 100;
            this.drawing_move = 1;
            this.last = num;
        }
        this.redraw();
    }

    re_combi_edgesub_move(num) {
        if (this.drawing_mode != -1 && this.drawing_move === 0 && this.point[num].type === 0) {
            var line_style = 40;
            var array;
            if (this.point[num].adjacent.indexOf(parseInt(this.last)) != -1) {
                array = "line";
                var key = (Math.min(num, this.last)).toString() + "," + (Math.max(num, this.last)).toString();
                this.re_line(array, key, line_style);
            }
            this.last = num;
            this.redraw();
        } else if (this.drawing_mode != -1 && this.drawing_move === 1 && this.point[num].type === 1) {
            var line_style = 3;
            var array;
            if (this.point[num].adjacent.indexOf(parseInt(this.last)) != -1) {
                array = "lineE";
                var key = (Math.min(num, this.last)).toString() + "," + (Math.max(num, this.last)).toString();
                this.re_line(array, key, line_style);
            }
            this.last = num;
            this.redraw();
        }
    }

    re_combi_battleship(x, y, num) {
        if ((this.mode.qa === "pu_q") ||
            (this.mode.qa === "pu_a" &&
                (!this["pu_q"].symbol[num] ||
                    (this["pu_q"].symbol[num] &&
                        !this["pu_q"].symbol[num][1].includes("battleship"))))) {
            if (this.point[num].type === 0) {
                this.last = num;
                this.lastx = x;
                this.lasty = y;
                if (this[this.mode.qa].symbol[num] && this[this.mode.qa].symbol[num][0] === 8) {
                    this.drawing_mode = 3;
                } else if (this[this.mode.qa].symbol[num] && this[this.mode.qa].symbol[num][0] === 7) {
                    this.drawing_mode = 2;
                } else {
                    this.drawing_mode = 1;
                }
            }
        }
    }

    re_combi_battleship_downright(num) {
        if ((this.mode.qa === "pu_q") ||
            (this.mode.qa === "pu_a" &&
                (!this["pu_q"].symbol[num] ||
                    (this["pu_q"].symbol[num] &&
                        !this["pu_q"].symbol[num][1].includes("battleship"))))) {
            if (this.point[num].type === 0) {
                this.last = num;
                if (this[this.mode.qa].symbol[num] && this[this.mode.qa].symbol[num][0] === 7) {
                    this.drawing_mode = 5;
                } else {
                    this.drawing_mode = 4;
                }
            }
        }
    }

    re_combi_battleship_move(x, y, num) {
        if ((this.mode.qa === "pu_q") ||
            (this.mode.qa === "pu_a" &&
                (!this["pu_q"].symbol[num] ||
                    (this["pu_q"].symbol[num] &&
                        !this["pu_q"].symbol[num][1].includes("battleship"))))) {
            if (this.drawing_mode === 5) {
                if (this[this.mode.qa].symbol[num]) {
                    this.record("symbol", num);
                    delete this[this.mode.qa].symbol[num];
                    this.record_replay("symbol", num);
                    this.redraw();
                }
                this.last = -1;
            } else if (this.drawing_mode === 4) {
                if (!this[this.mode.qa].symbol[num] || this[this.mode.qa].symbol[num][0] !== 7) {
                    this.record("symbol", num);
                    this[this.mode.qa].symbol[num] = [7, "battleship_B", 2];
                    this.record_replay("symbol", num);
                    this.redraw();
                }
                this.last = -1;
            } else if (this.drawing_mode === 3) {
                if (!this[this.mode.qa].symbol[num] || this[this.mode.qa].symbol[num][0] !== 8) {
                    this.record("symbol", num);
                    this[this.mode.qa].symbol[num] = [8, "battleship_B", 2];
                    this.record_replay("symbol", num);
                    this.redraw();
                }
                this.last = -1;
            } else if (this.drawing_mode === 2) {
                if (!this[this.mode.qa].symbol[num] || this[this.mode.qa].symbol[num][0] !== 7) {
                    this.record("symbol", num);
                    this[this.mode.qa].symbol[num] = [7, "battleship_B", 2];
                    this.record_replay("symbol", num);
                    this.redraw();
                }
                this.last = -1;
            } else if (this.drawing_mode === 1) {
                if ((x - this.lastx) ** 2 + (y - this.lasty) ** 2 < (0.3 * this.size) ** 2) {
                    return;
                }
                var battleshipdirection = this.direction_battleship4(x, y, this.lastx, this.lasty);
                // battleshipdirection = 1 (left pointing), 0 (up pointing), 3 (right pointing), 2 (down pointing)
                var a = [6, 5, 4, 3];
                if (!this[this.mode.qa].symbol[this.last] || this[this.mode.qa].symbol[this.last][0] !== a[battleshipdirection]) {
                    this.record("symbol", this.last);
                    this[this.mode.qa].symbol[this.last] = [a[battleshipdirection], "battleship_B", 2];
                    this.record_replay("symbol", this.last);
                    this.redraw();
                }
                this.drawing_mode = -1;
                this.last = -1;
            }
        }
    }

    re_combi_battleship_up(x, y, num) {
        if ((this.mode.qa === "pu_q") ||
            (this.mode.qa === "pu_a" &&
                (!this["pu_q"].symbol[num] ||
                    (this["pu_q"].symbol[num] &&
                        !this["pu_q"].symbol[num][1].includes("battleship"))))) {
            if (this.drawing_mode === 1) {
                if (!this[this.mode.qa].symbol[num]) {
                    this.record("symbol", num);
                    this[this.mode.qa].symbol[this.last] = [2, "battleship_B", 2];
                    this.record_replay("symbol", num);
                } else if (this[this.mode.qa].symbol[num][0] === 2) {
                    this.record("symbol", num);
                    this[this.mode.qa].symbol[this.last] = [1, "battleship_B", 2];
                    this.record_replay("symbol", num);
                } else if (this[this.mode.qa].symbol[num][0] === 1) {
                    this.record("symbol", num);
                    this[this.mode.qa].symbol[this.last] = [8, "battleship_B", 2];
                    this.record_replay("symbol", num);
                } else {
                    this.record("symbol", num);
                    delete this[this.mode.qa].symbol[num];
                    this.record_replay("symbol", num);
                }
            } else if (this.drawing_mode == 5 && (this.last === num)) {
                this.record("symbol", num);
                delete this[this.mode.qa].symbol[num];
                this.record_replay("symbol", num);
            } else if (this.drawing_mode == 4 && (this.last === num)) {
                this.record("symbol", num);
                this[this.mode.qa].symbol[this.last] = [7, "battleship_B", 2];
                this.record_replay("symbol", num);
            } else if (this.drawing_mode == 3 && (this.last === num)) {
                this.record("symbol", num);
                this[this.mode.qa].symbol[this.last] = [7, "battleship_B", 2];
                this.record_replay("symbol", num);
            } else if (this.drawing_mode == 2 && (this.last === num)) {
                this.record("symbol", num);
                delete this[this.mode.qa].symbol[num];
                this.record_replay("symbol", num);
            }
            this.redraw();
        }
        this.drawing_mode = -1; // always exit drawing mode
        this.last = -1;
    }

    get_neighbors(num, options = 'all') {
        let neighbors;
        let neighbors2;
        let col_num = (num % (this.nx0));
        let row_num = parseInt(num / this.nx0);

        //Improved and simplified version
        if (options === 'edges') {
            neighbors = this.point[num].neighbor;
        } else if (options === 'adjacent') {
            neighbors = this.point[num].adjacent;
        } else {
            if (this.gridtype === "cairo_pentagonal") {
                // neighbors = this.point[num].neighbor; // Currently eliminating some other cell markings so ignore for now
                neighbors = [];
            } else if (this.gridtype === "pyramid") {
                let offset;
                if (row_num % 2 === 0) { // even row
                    offset = 0;
                } else { // odd row
                    offset = 2;
                }
                neighbors2 = [row_num * this.nx0 + 3 * this.nx0 * this.ny0 + col_num - 1, // left middle
                    row_num * this.nx0 + 3 * this.nx0 * this.ny0 + col_num, // right middle,
                    4 * this.nx0 * this.ny0 + num * 2, // bottom left middle
                    4 * this.nx0 * this.ny0 + num * 2 + 1, // bottom right middle
                    4 * this.nx0 * this.ny0 + num * 2 - this.nx0 * 2 - 1 + offset, // top left middle
                    4 * this.nx0 * this.ny0 + num * 2 + 1 - this.nx0 * 2 - 1 + offset // top right middle
                ]
                neighbors = neighbors2.concat(this.point[num].surround);
            } else if (this.gridtype === "tetrakis_square") {
                neighbors = this.point[num].surround.concat(this.point[num].neighbor);
            } else {
                neighbors = this.point[num].surround.concat(this.point[num].neighbor);
            }
        }
        return neighbors;
    }

    re_combi_star_reduced(num) {
        let star_type = 2;
        if (this.point[num].type === 0) {
            if (!this[this.mode.qa].symbol[num]) {
                this.undoredo_counter = this.undoredo_counter + 1; // caneff: never reuses a group id (#1040)
                let neighbors = this.get_neighbors(num);
                for (let i = 0; i < neighbors.length; i++) {
                    if (this[this.mode.qa].symbol[neighbors[i]]) {
                        this.record("symbol", neighbors[i], this.undoredo_counter);
                        delete this[this.mode.qa].symbol[neighbors[i]];
                        this.record_replay("symbol", neighbors[i], this.undoredo_counter);
                    }
                }
                this.record("symbol", num, this.undoredo_counter);
                this[this.mode.qa].symbol[num] = [star_type, "star", 2];
                this.record_replay("symbol", num, this.undoredo_counter);
            } else {
                this.record("symbol", num);
                delete this[this.mode.qa].symbol[num];
                this.record_replay("symbol", num);
                this.drawing_mode = 2;
            }
            this.redraw();
        }
    }

    re_combi_star(num) {
        let star_type = 2;
        switch (this.point[num].type) {
            case 0:
                if (!this[this.mode.qa].symbol[num]) {
                    this.undoredo_counter = this.undoredo_counter + 1; // caneff: never reuses a group id (#1040)
                    // Disabling dots clean up for ipad/mobile until better solution is figured
                    // let neighbors = this.get_neighbors(num);
                    // for (let i = 0; i < neighbors.length; i++) {
                    //     if (this[this.mode.qa].symbol[neighbors[i]]) {
                    //         this.record("symbol", neighbors[i], this.undoredo_counter);
                    //         delete this[this.mode.qa].symbol[neighbors[i]];
                    //     }
                    // }
                    this.record("symbol", num, this.undoredo_counter);
                    this[this.mode.qa].symbol[num] = [star_type, "star", 2];
                    this.record_replay("symbol", num, this.undoredo_counter);
                } else if (this[this.mode.qa].symbol[num][0] === star_type) {
                    this.record("symbol", num);
                    this[this.mode.qa].symbol[num] = [0, "star", 2];
                    this.record_replay("symbol", num);
                    this.drawing_mode = 1;
                } else {
                    this.record("symbol", num);
                    delete this[this.mode.qa].symbol[num];
                    this.record_replay("symbol", num);
                    this.drawing_mode = 2;
                }
                this.redraw();
                break;
            case 1:
            case 2:
            case 3:
            case 4:
                if (!this[this.mode.qa].symbol[num]) {
                    this.record("symbol", num);
                    this[this.mode.qa].symbol[num] = [12, "circle_SS", 2];
                    this.record_replay("symbol", num);
                } else {
                    this.record("symbol", num);
                    delete this[this.mode.qa].symbol[num];
                    this.record_replay("symbol", num);
                }
                this.redraw();
                break;
        }
    }

    re_combi_star_downright(num) {
        switch (this.point[num].type) {
            case 0:
                if (!this[this.mode.qa].symbol[num]) {
                    this.record("symbol", num);
                    this[this.mode.qa].symbol[num] = [0, "star", 2];
                    this.record_replay("symbol", num);
                    this.drawing_mode = 1;
                } else {
                    this.record("symbol", num);
                    delete this[this.mode.qa].symbol[num];
                    this.record_replay("symbol", num);
                    this.drawing_mode = 2;
                }
                this.redraw();
                break;
            case 1:
            case 2:
            case 3:
            case 4:
                if (!this[this.mode.qa].symbol[num]) {
                    this.record("symbol", num);
                    this[this.mode.qa].symbol[num] = [12, "circle_SS", 2];
                    this.record_replay("symbol", num);
                } else {
                    this.record("symbol", num);
                    delete this[this.mode.qa].symbol[num];
                    this.record_replay("symbol", num);
                }
                this.redraw();
                break;
        }
    }

    re_combi_star_move(num) {
        if (this.point[num].type === 0) {
            if (this.drawing_mode === 1 &&
                (!this[this.mode.qa].symbol[num] || this[this.mode.qa].symbol[num][0] != 0)) {
                this.record("symbol", num);
                this[this.mode.qa].symbol[num] = [0, "star", 2];
                this.record_replay("symbol", num);
            } else if (this.drawing_mode === 2 && this[this.mode.qa].symbol[num]) {
                this.record("symbol", num);
                delete this[this.mode.qa].symbol[num];
                this.record_replay("symbol", num);
            }
            this.redraw();
        }
    }

    re_combi_mines_reduced(num) {
        if (this.point[num].type === 0) {
            if (!this[this.mode.qa].symbol[num]) {
                this.undoredo_counter = this.undoredo_counter + 1; // caneff: never reuses a group id (#1040)
                let neighbors = this.get_neighbors(num);
                for (let i = 0; i < neighbors.length; i++) {
                    if (this[this.mode.qa].symbol[neighbors[i]]) {
                        this.record("symbol", neighbors[i], this.undoredo_counter);
                        delete this[this.mode.qa].symbol[neighbors[i]];
                        this.record_replay("symbol", neighbors[i], this.undoredo_counter);
                    }
                }
                this.record("symbol", num, this.undoredo_counter);
                this[this.mode.qa].symbol[num] = [4, "sun_moon", 2];
                this.record_replay("symbol", num, this.undoredo_counter);
            } else {
                this.record("symbol", num);
                delete this[this.mode.qa].symbol[num];
                this.record_replay("symbol", num);
                this.drawing_mode = 2;
            }
            this.redraw();
        }
    }

    re_combi_mines(num) {
        switch (this.point[num].type) {
            case 0:
                if (!this[this.mode.qa].symbol[num]) {
                    this.undoredo_counter = this.undoredo_counter + 1; // caneff: never reuses a group id (#1040)
                    let neighbors = this.get_neighbors(num);
                    for (let i = 0; i < neighbors.length; i++) {
                        if (this[this.mode.qa].symbol[neighbors[i]]) {
                            this.record("symbol", neighbors[i], this.undoredo_counter);
                            delete this[this.mode.qa].symbol[neighbors[i]];
                            this.record_replay("symbol", neighbors[i], this.undoredo_counter);
                        }
                    }
                    this.record("symbol", num, this.undoredo_counter);
                    this[this.mode.qa].symbol[num] = [4, "sun_moon", 2];
                    this.record_replay("symbol", num, this.undoredo_counter);
                } else if (this[this.mode.qa].symbol[num][0] === 4) {
                    this.record("symbol", num);
                    this[this.mode.qa].symbol[num] = [0, "star", 2];
                    this.record_replay("symbol", num);
                    this.drawing_mode = 1;
                } else {
                    this.record("symbol", num);
                    delete this[this.mode.qa].symbol[num];
                    this.record_replay("symbol", num);
                    this.drawing_mode = 2;
                }
                this.redraw();
                break;
            case 1:
            case 2:
            case 3:
            case 4:
                if (!this[this.mode.qa].symbol[num]) {
                    this.record("symbol", num);
                    this[this.mode.qa].symbol[num] = [12, "circle_SS", 2];
                    this.record_replay("symbol", num);
                } else {
                    this.record("symbol", num);
                    delete this[this.mode.qa].symbol[num];
                    this.record_replay("symbol", num);
                }
                this.redraw();
                break;
        }
    }

    re_combi_doublemines_reduced(num) {
        if (this.point[num].type === 0) {
            if (!this[this.mode.qa].symbol[num]) {
                this.undoredo_counter = this.undoredo_counter + 1; // caneff: never reuses a group id (#1040)
                let neighbors = this.get_neighbors(num);
                for (let i = 0; i < neighbors.length; i++) {
                    if (this[this.mode.qa].symbol[neighbors[i]]) {
                        this.record("symbol", neighbors[i], this.undoredo_counter);
                        delete this[this.mode.qa].symbol[neighbors[i]];
                        this.record_replay("symbol", neighbors[i], this.undoredo_counter);
                    }
                }
                this.record("symbol", num, this.undoredo_counter);
                this[this.mode.qa].symbol[num] = [4, "sun_moon", 2];
                this.record_replay("symbol", num, this.undoredo_counter);
            } else if (this[this.mode.qa].symbol[num][0] === 4) {
                this.record("symbol", num);
                this[this.mode.qa].symbol[num] = [5, "sun_moon", 2];
                this.record_replay("symbol", num);
            } else {
                this.record("symbol", num);
                delete this[this.mode.qa].symbol[num];
                this.record_replay("symbol", num);
                this.drawing_mode = 2;
            }
            this.redraw();
        }
    }

    re_combi_doublemines(num) {
        switch (this.point[num].type) {
            case 0:
                if (!this[this.mode.qa].symbol[num]) {
                    this.undoredo_counter = this.undoredo_counter + 1; // caneff: never reuses a group id (#1040)
                    let neighbors = this.get_neighbors(num);
                    for (let i = 0; i < neighbors.length; i++) {
                        if (this[this.mode.qa].symbol[neighbors[i]]) {
                            this.record("symbol", neighbors[i], this.undoredo_counter);
                            delete this[this.mode.qa].symbol[neighbors[i]];
                            this.record_replay("symbol", neighbors[i], this.undoredo_counter);
                        }
                    }
                    this.record("symbol", num, this.undoredo_counter);
                    this[this.mode.qa].symbol[num] = [4, "sun_moon", 2];
                    this.record_replay("symbol", num, this.undoredo_counter);
                } else if (this[this.mode.qa].symbol[num][0] === 4) {
                    this.record("symbol", num);
                    this[this.mode.qa].symbol[num] = [5, "sun_moon", 2];
                    this.record_replay("symbol", num);
                } else if (this[this.mode.qa].symbol[num][0] === 5) {
                    this.record("symbol", num);
                    this[this.mode.qa].symbol[num] = [0, "star", 2];
                    this.record_replay("symbol", num);
                    this.drawing_mode = 1;
                } else {
                    this.record("symbol", num);
                    delete this[this.mode.qa].symbol[num];
                    this.record_replay("symbol", num);
                    this.drawing_mode = 2;
                }
                this.redraw();
                break;
            case 1:
            case 2:
            case 3:
            case 4:
                if (!this[this.mode.qa].symbol[num]) {
                    this.record("symbol", num);
                    this[this.mode.qa].symbol[num] = [12, "circle_SS", 2];
                    this.record_replay("symbol", num);
                } else {
                    this.record("symbol", num);
                    delete this[this.mode.qa].symbol[num];
                    this.record_replay("symbol", num);
                }
                this.redraw();
                break;
        }
    }

    re_combi_mines_downright(num) {
        switch (this.point[num].type) {
            case 0:
                if (!this[this.mode.qa].symbol[num]) {
                    this.record("symbol", num);
                    this[this.mode.qa].symbol[num] = [0, "star", 2];
                    this.record_replay("symbol", num);
                    this.drawing_mode = 1;
                } else {
                    this.record("symbol", num);
                    delete this[this.mode.qa].symbol[num];
                    this.record_replay("symbol", num);
                    this.drawing_mode = 2;
                }
                this.redraw();
                break;
            case 1:
            case 2:
            case 3:
            case 4:
                if (!this[this.mode.qa].symbol[num]) {
                    this.record("symbol", num);
                    this[this.mode.qa].symbol[num] = [12, "circle_SS", 2];
                    this.record_replay("symbol", num);
                } else {
                    this.record("symbol", num);
                    delete this[this.mode.qa].symbol[num];
                    this.record_replay("symbol", num);
                }
                this.redraw();
                break;
        }
    }

    re_combi_mines_move(num) {
        if (this.point[num].type === 0) {
            if (this.drawing_mode === 1 &&
                (!this[this.mode.qa].symbol[num] || this[this.mode.qa].symbol[num][0] != 0)) {
                this.record("symbol", num);
                this[this.mode.qa].symbol[num] = [0, "star", 2];
                this.record_replay("symbol", num);
            } else if (this.drawing_mode === 2 && this[this.mode.qa].symbol[num]) {
                this.record("symbol", num);
                delete this[this.mode.qa].symbol[num];
                this.record_replay("symbol", num);
            }
            this.redraw();
        }
    }

    re_combi_tents(num) {
        this.drawing_mode = 100;
        this.first = num;
        this.last = num;
        this.redraw();
    }

    re_combi_tents_move(num) {
        if (this.drawing_mode != -1 && this.point[num].type === 0) {
            let line_style = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][1];
            var array;
            if (this.point[num].adjacent.indexOf(parseInt(this.last)) != -1) {
                array = "line";
                var key = (Math.min(num, this.last)).toString() + "," + (Math.max(num, this.last)).toString();
                this.re_line(array, key, line_style);
            }
            this.last = num;
            this.redraw();
        }
    }

    re_combi_tents_up(num) {
        let firstsymbol = [2, "tents", 2];
        let secondsymbol = [8, "ox_B", 2];

        // If its right click up event then reverse the order of symbols
        if (this.mouse_click_last === 2) {
            firstsymbol = [8, "ox_B", 2];
            secondsymbol = [2, "tents", 2];
        }

        if (this.point[num].type === 0 && this.last === num && this.first === num) {
            if (!this[this.mode.qa].symbol[num]) {
                this.record("symbol", num);
                this[this.mode.qa].symbol[num] = firstsymbol;
                this.record_replay("symbol", num);
            } else if (this[this.mode.qa].symbol[num][0] === firstsymbol[0]) {
                this.record("symbol", num);
                this[this.mode.qa].symbol[num] = secondsymbol;
                this.record_replay("symbol", num);
            } else {
                this.record("symbol", num);
                delete this[this.mode.qa].symbol[num];
                this.record_replay("symbol", num);
            }
        }
        this.drawing_mode = -1;
        this.first = -1;
        this.last = -1;
        this.redraw();
    }

    re_combi_magnets(num) {
        if (!this[this.mode.qa].symbol[num] && this[this.mode.qa].surface[num] != 1) {
            this.set_value("symbol", num, [2, "math_G", 2]);
        } else if (this[this.mode.qa].symbol[num] && this[this.mode.qa].symbol[num][0] === 2) {
            this.set_value("symbol", num, [3, "math_G", 2]);
        } else if (this[this.mode.qa].symbol[num] && this[this.mode.qa].symbol[num][0] === 3) {
            this.remove_value("symbol", num);
            this.set_surface(num, 1, undefined);
        } else if (this[this.mode.qa].surface[num] && this[this.mode.qa].surface[num] == 1) {
            this.remove_surface(num);
        }
        this.redraw();
    }

    re_combi_magnets_downright(num) {
        if (!this[this.mode.qa].symbol[num] && this[this.mode.qa].surface[num] != 1) {
            this.set_surface(num, 1, undefined);
        } else if (this[this.mode.qa].symbol[num] && this[this.mode.qa].symbol[num][0] === 2) {
            this.remove_value("symbol", num);
        } else if (this[this.mode.qa].symbol[num] && this[this.mode.qa].symbol[num][0] === 3) {
            this.set_value("symbol", num, [2, "math_G", 2]);
        } else if (this[this.mode.qa].surface[num] && this[this.mode.qa].surface[num] == 1) {
            this.remove_surface(num);
            this.set_value("symbol", num, [3, "math_G", 2]);
        }
        this.redraw();
    }

    re_combi_arrowS_up(num) {
        if (this.point[num].type === 0 && this.last === num && this.first === num) {
            if (this[this.mode.qa].symbol[this.last] && this[this.mode.qa].symbol[this.last][1] === "arrow_S") {
                this.record("symbol", this.last);
                delete this[this.mode.qa].symbol[this.last];
                this.record_replay("symbol", this.last);
            }
        }
        this.drawing_mode = -1;
        this.first = -1;
        this.last = -1;
        this.redraw();
    }

    re_combi_arrowS(x, y, num) {
        if (this.point[num].type === 0) {
            this.first = num;
            this.last = num;
            this.lastx = x;
            this.lasty = y;
            this.drawing_mode = 1;
        }
    }

    re_combi_arrowS_move(x, y, num) {
        if (this.drawing_mode === 1) {
            var arrowdirection;
            if ((x - this.lastx) ** 2 + (y - this.lasty) ** 2 > (0.3 * this.size) ** 2) {
                arrowdirection = this.direction_arrow8(x, y, this.lastx, this.lasty);
            } else {
                return;
            }
            var a = [3, 1, 5, 7, 2, 4, 8, 6];
            this.record("symbol", this.last);
            this[this.mode.qa].symbol[this.last] = [a[arrowdirection], "arrow_S", 2];
            this.record_replay("symbol", this.last);
            this.drawing_mode = -1;
            this.last = -1;
            this.redraw();
        }
    }

    re_combi_numfl_up(num) {
        if (this.point[num].type === 0 && this.last === num && this.first === num) {
            if (!this[this.mode.qa].number[this.last] || this[this.mode.qa].number[this.last][0] != "5") {
                this.record("number", this.last);
                this[this.mode.qa].number[this.last] = ["5", 2, "1"];
                this.record_replay("number", this.last);
            } else {
                this.record("number", this.last);
                delete this[this.mode.qa].number[this.last];
                this.record_replay("number", this.last);
            }
        }
        this.drawing_mode = -1;
        this.first = -1;
        this.last = -1;
        this.redraw();
    }

    re_combi_numfl(x, y, num) {
        if (this.point[num].type === 0) {
            this.first = num;
            this.last = num;
            this.lastx = x;
            this.lasty = y;
            this.drawing_mode = 1;
        }
    }

    re_combi_numfl_move(x, y, num) {
        if (this.drawing_mode === 1) {
            var arrowdirection;
            if ((x - this.lastx) ** 2 + (y - this.lasty) ** 2 > (0.3 * this.size) ** 2) {
                arrowdirection = this.direction_num8(x, y, this.lastx, this.lasty);
            } else {
                return;
            }
            var a = ["4", "1", "2", "3", "6", "9", "8", "7"];
            this.record("number", this.last);
            this[this.mode.qa].number[this.last] = [a[arrowdirection], 2, "1"];
            this.record_replay("number", this.last);
            this.drawing_mode = -1;
            this.last = -1;
            this.redraw();
        }
    }

    re_combi_alfl_up(num) {
        if (this.point[num].type === 0 && this.last === num && this.first === num) {
            if (!this[this.mode.qa].number[this.last] || this[this.mode.qa].number[this.last][0] != "E") {
                this.record("number", this.last);
                this[this.mode.qa].number[this.last] = ["E", 2, "1"];
                this.record_replay("number", this.last);
            } else {
                this.record("number", this.last);
                delete this[this.mode.qa].number[this.last];
                this.record_replay("number", this.last);
            }
        }
        this.drawing_mode = -1;
        this.first = -1;
        this.last = -1;
        this.redraw();
    }

    re_combi_alfl(x, y, num) {
        if (this.point[num].type === 0) {
            this.first = num;
            this.last = num;
            this.lastx = x;
            this.lasty = y;
            this.drawing_mode = 1;
        }
    }

    re_combi_alfl_move(x, y, num) {
        if (this.drawing_mode === 1) {
            var arrowdirection;
            if ((x - this.lastx) ** 2 + (y - this.lasty) ** 2 > (0.3 * this.size) ** 2) {
                arrowdirection = this.direction_num8(x, y, this.lastx, this.lasty);
            } else {
                return;
            }
            var a = ["D", "A", "B", "C", "F", "-", "H", "G"];
            this.record("number", this.last);
            this[this.mode.qa].number[this.last] = [a[arrowdirection], 2, "1"];
            this.record_replay("number", this.last);
            this.drawing_mode = -1;
            this.last = -1;
            this.redraw();
        }
    }

    direction_num8(x, y, x0, y0) {
        var angle = Math.atan2(y - y0, x - x0) * 360 / 2 / Math.PI;
        var a;
        if (angle < -157.5 || angle > 157.5) {
            a = 0;
        } else if (angle > -157.5 && angle < -112.5) {
            a = 1;
        } else if (angle > -112.5 && angle < -67.5) {
            a = 2;
        } else if (angle > -67.5 && angle < -22.5) {
            a = 3;
        } else if (angle > -22.5 && angle < 22.5) {
            a = 4;
        } else if (angle > 22.5 && angle < 67.5) {
            a = 5;
        } else if (angle > 67.5 && angle < 112.5) {
            a = 6;
        } else if (angle > 112.5 && angle < 157.5) {
            a = 7;
        }
        return a;
    }

    /////////////////////////////////
    //   draw
    /////////////////////////////////

    update_bg_image_url(url) {
        this.bg_image_data.url = url;

        this.bg_image_canvas = null;

        this.bg_image = new Image();
        this.bg_image.crossOrigin = "anonymous";
        this.bg_image.src = this.bg_image_data.url;
        this.bg_image.onload = () => this.extract_bg_image_pixels();
    }

    extract_bg_image_pixels() {
        if (this.bg_image) {
            let data = this.bg_image_data;

            // Create a temporary canvas and write the image to it
            let canvas = Puzzle.host.newCanvas();
            let ctx = canvas.getContext('2d');
            canvas.width = this.bg_image.width;
            canvas.height = this.bg_image.height;
            ctx.drawImage(this.bg_image, 0, 0);

            // Extract the canvas data
            let raw_data = ctx.getImageData(0, 0, canvas.width, canvas.height);

            // Set alpha channel if given an opacity parameter
            if (data.opacity >= 0 && data.opacity < 100) {
                let opacity = 255 * data.opacity / 100;
                opacity = Math.max(0, Math.min(opacity, 255));

                for (let i = 0; i < raw_data.data.length; i += 4)
                    raw_data.data[i + 3] = opacity;
            }

            // Mask out white pixels if requested
            if (data.mask_white) {
                const t = data.threshold;
                for (let i = 0; i < raw_data.data.length; i += 4) {
                    let [r, g, b] = raw_data.data.slice(i, i + 3);
                    if (r > t && g > t && b > t)
                        raw_data.data[i + 3] = 0;
                }
            }

            // Write the data back to the canvas for drawing
            ctx.putImageData(raw_data, 0, 0);

            this.bg_image_canvas = canvas;

            this.redraw();
        }
    }

    // caneff: `values` are the Background form's, as its boxes hold them: a number that does not parse is left out of the data (#918)
    update_bg_image_attrs(values) {
        for (let v of ['x', 'y', 'width', 'height', 'opacity', 'threshold']) {
            let value = parseInt(values[v]);

            if (!Number.isNaN(value))
                this.bg_image_data[v] = value;
            else
                delete this.bg_image_data[v];
        }
        this.bg_image_data.foreground = Boolean(values.foreground);
        this.bg_image_data.mask_white = Boolean(values.mask_white);
        this.extract_bg_image_pixels();
    }

    // caneff: how many times the image's numbers are drawn larger than they are written, as the cell size has changed since (#874, #883)
    bg_image_scale() {
        return this.size / this.link_size;
    }

    // caneff: bg_image_data with its place and size in the current cell size, which is what a link says the size is (#874); the fork's
    // pages write the link's own size, so there it changes nothing (#883), and index.html's Display size still does
    bg_image_data_at_size() {
        let data = Object.assign({}, this.bg_image_data);
        let scale = this.bg_image_scale();
        // The image's own size is drawn scaled too, but a link holds no such size: write it, or Penpa+ draws it unscaled
        if (scale !== 1 && !data.width && !data.height && this.bg_image && this.bg_image.width) {
            data.width = this.bg_image.width;
            data.height = this.bg_image.height;
        }
        for (let v of ['x', 'y', 'width', 'height'])
            if (data[v] !== undefined)
                data[v] = Math.round(data[v] * scale);
        return data;
    }

    draw_bg_image() {
        if (this.bg_image && this.bg_image_canvas) {
            let data = this.bg_image_data;
            let scale = this.bg_image_scale(); // caneff: (#874)

            // Take the width/height from the given parameters or from the given image if not
            let width = data.width,
                height = data.height;
            if (!width) {
                if (!height) {
                    width = this.bg_image.width;
                    height = this.bg_image.height;
                } else
                    width = (this.bg_image.width / this.bg_image.height) * height;
            } else if (!height)
                height = (this.bg_image.height / this.bg_image.width) * width;

            this.ctx.drawImage(this.bg_image_canvas, data.x * scale, data.y * scale, width * scale, height * scale); // caneff: scaled with the cell size (#874)
        }
    }

    redraw(svgcall = false, check_sol = true) {
        try {
            if (check_sol) {
                // caneff: a checker error is logged and must not skip the draw. The check comes first, as the draw shows its conflicts.
                try {
                    const verdict = this.check_solution();
                    if (verdict.newly_solved) {
                        this.solved_notice(verdict);
                    }
                } catch (err) {
                    console.error(err);
                }
            }
            panel_pu.draw_panel();
            PatchRedraw.paint(this, svgcall); // caneff: a large board repaints only what changed (#987)
            this.set_redoundocolor();
        }
            // don't crash the UI
        catch (err) {
            console.error(err);
        }
    }

    set_redoundocolor() {
        setControl('tb_redo', 'disabled', (this[this.mode.qa].command_redo.__a.length === 0) ? 'disabled' : ''); // caneff: #923
        setControl('tb_undo', 'disabled', (this[this.mode.qa].command_undo.__a.length === 0) ? 'disabled' : ''); // caneff: #923
    }

    flushcanvas(svgcall) {
        if (svgcall) {
            this.ctx.fillStyle = Color.TRANSPARENTWHITE;
            this.ctx.fillRect(0, 0, this.canvasx, this.canvasy);
        } else {
            this.ctx.fillStyle = Color.WHITE;
            this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
        }
    }

    draw() {
        return; //override
    }

    draw_frame() {
        for (var i in this.frame) {
            if (this.frame[i] && !this.pu_q.deletelineE[i]) {
                set_line_style(this.ctx, this.frame[i]);
                var i1 = i.split(",")[0];
                var i2 = i.split(",")[1];
                this.ctx.beginPath();
                this.ctx.moveTo(this.point[i1].x, this.point[i1].y);
                this.ctx.lineTo(this.point[i2].x, this.point[i2].y);
                this.ctx.stroke();
            }
        }
    }

    draw_frameBold() {
        /*frame-B*/
        for (var i in this.frame) {
            if (this.frame[i] === 2 && !this.pu_q.deletelineE[i]) {
                set_line_style(this.ctx, this.frame[i]);
                var i1 = i.split(",")[0];
                var i2 = i.split(",")[1];
                this.ctx.beginPath();
                this.ctx.moveTo(this.point[i1].x, this.point[i1].y);
                this.ctx.lineTo(this.point[i2].x, this.point[i2].y);
                this.ctx.stroke();
            }
        }
    }

    draw_polygonsp(pu) {
        for (var i = 0; i < this[pu].polygon.length; i++) {
            if (this[pu].polygon[i][0] != null) {
                this.ctx.setLineDash([]);
                this.ctx.lineCap = "square";
                if (this.custom_colors_on && this[pu + "_col"].polygon[i]) {
                    this.ctx.strokeStyle = this[pu + "_col"].polygon[i];
                    this.ctx.fillStyle = this[pu + "_col"].polygon[i];
                } else {
                    this.ctx.strokeStyle = Color.BLACK;
                    this.ctx.fillStyle = Color.BLACK;
                }
                this.ctx.lineWidth = 1;
                this.ctx.beginPath();
                this.ctx.moveTo(this.point[this[pu].polygon[i][0]].x, this.point[this[pu].polygon[i][0]].y);
                for (var j = 1; j < this[pu].polygon[i].length; j++) {
                    this.ctx.lineTo(this.point[this[pu].polygon[i][j]].x, this.point[this[pu].polygon[i][j]].y);
                }
                this.ctx.stroke();
                this.ctx.fill();
            }
        }
    }

    draw_surface(pu, num = "") {
        if (num) {
            var keys = [],
                key0 = num + "";
            if (this[pu].surface[key0]) {
                keys.push(key0);
            }
            for (var i = 0; i < this.point[num].adjacent.length; i++) {
                key0 = this.point[num].adjacent[i] + "";
                if (keys.indexOf(key0) === -1 && this[pu].surface[key0]) {
                    keys.push(key0);
                }
            }
        } else {
            var keys = Object.keys(this[pu].surface);
        }
        const draw_cell = (i) => {
            // XXX [ZW] Not sure why this was happening (grid resizing...?) but if this gets
            // called with a cell with no surrounding vertices, bail out to continue rendering
            if (this.point[i].surround.length == 0) {
                return;
            }

            this.ctx.beginPath();
            this.ctx.moveTo(this.point[this.point[i].surround[0]].x, this.point[this.point[i].surround[0]].y);
            for (var j = 1; j < this.point[i].surround.length; j++) {
                this.ctx.lineTo(this.point[this.point[i].surround[j]].x, this.point[this.point[i].surround[j]].y);
            }
            this.ctx.closePath();
            this.ctx.fill();
            this.ctx.stroke();
        }

        const draw_cell_multi = (i, colors, cc) => {
            // XXX [ZW] Not sure why this was happening (grid resizing...?) but if this gets
            // called with a cell with no surrounding vertices, bail out to continue rendering
            if (this.point[i].surround.length == 0) {
                return;
            }
            if (!colors.length)
                return;

            // Use an empty array if none was provided. Empty array is like an array with undefined in each slot
            if (!cc)
                cc = [];

            // Kinda weird hack: if there's too few colors, duplicate each of them. This
            // is because the basic drawing technique we use for multi-color where each color
            // gets a triangle. If there's too few colors, the outer edges of the triangles 
            // might be inside the cell, leaving some blank area.
            while (colors.length < 3) {
                let new_colors = [],
                    new_cc = []
                for (let c in colors) {
                    new_colors.push(colors[c]);
                    new_colors.push(colors[c]);
                    new_cc.push(cc[c]);
                    new_cc.push(cc[c]);
                }
                colors = new_colors;
                cc = new_cc;
            }

            // Create a clipping path using the boundaries of this cell
            this.ctx.save();
            this.ctx.beginPath();
            this.ctx.moveTo(this.point[this.point[i].surround[0]].x, this.point[this.point[i].surround[0]].y);
            for (var j = 1; j < this.point[i].surround.length; j++) {
                this.ctx.lineTo(this.point[this.point[i].surround[j]].x, this.point[this.point[i].surround[j]].y);
            }
            this.ctx.clip();

            // Helper to get a point far away at a given angle from the center point of a cell
            const get_ray = (point, n) => {
                let angle = n * 2 * Math.PI / colors.length - 1.2;
                let dist = 2 * this.size;
                return [point.x + Math.cos(angle) * dist, point.y + Math.sin(angle) * dist];
            };

            // Draw wedges for each color
            let n = 0;
            for (let c in colors) {
                set_surface_style(this.ctx, colors[c]);
                if (cc) {
                    this.ctx.fillStyle = cc[c];
                    this.ctx.strokeStyle = cc[c];
                }

                this.ctx.beginPath();
                this.ctx.moveTo(this.point[i].x, this.point[i].y);
                this.ctx.lineTo(...get_ray(this.point[i], n));
                this.ctx.lineTo(...get_ray(this.point[i], n + 1));
                this.ctx.closePath();
                this.ctx.fill();

                this.ctx.stroke();

                n++;
            }

            // Take away the clipping path
            this.ctx.restore();
        }

        // Draw normal surface colors
        for (var k = 0; k < keys.length; k++) {
            var i = keys[k];
            if (this.rect_surface_draw && this.surface_remove && this.selection.includes(parseInt(i)))
                continue;
            // Draw multi-color cell if there's more than one value
            if (Array.isArray(this[pu].surface[i]))
                draw_cell_multi(i, this[pu].surface[i], this[pu + "_col"].surface[i]);
            else {
                set_surface_style(this.ctx, this[pu].surface[i]);
                if (this.custom_colors_on && this[pu + "_col"].surface[i]) {
                    this.ctx.fillStyle = this[pu + "_col"].surface[i];
                    this.ctx.strokeStyle = this.ctx.fillStyle;
                }
                draw_cell(i);
            }
        }

        // Draw rectangular surface add/remove if currently active
        if (this.rect_surface_draw && !this.surface_remove) {
            let color = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][1];
            if (this.rect_surface_secondary)
                color = this.secondcolor;

            set_surface_style(this.ctx, color);

            if (this.custom_colors_on) {
                let cc = this.get_surface_color(color);
                this.ctx.fillStyle = cc;
                this.ctx.strokeStyle = this.ctx.fillStyle;
            }

            for (var i of this.selection)
                draw_cell(i);
        }
    }

    draw_freecircle() {
        /*free_circle*/
        if (((this.mode[this.mode.qa].edit_mode === "line" || this.mode[this.mode.qa].edit_mode === "lineE") && this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === "3") || this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === "polygon") {
            this.ctx.setLineDash([]);
            this.ctx.fillStyle = Color.TRANSPARENTBLACK;
            if (this.drawing && this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === "polygon") {
                this.ctx.strokeStyle = Color.RED;
            } else {
                this.ctx.strokeStyle = Color.BLUE_LIGHT;
            }
            this.ctx.lineWidth = 4;
            this.ctx.lineCap = "round"; // caneff: not whatever was drawn last, which a patch may not draw (#987)
            let i1 = this.freelinecircle_g[0];
            let i2 = this.freelinecircle_g[1];
            if (i1 != -1) {
                this.draw_circle(this.ctx, this.point[i1].x, this.point[i1].y, 0.3);
            }
            if (i2 != -1) {
                this.draw_circle(this.ctx, this.point[i2].x, this.point[i2].y, 0.3);
            }
            // Preview the line 
            if (i1 != -1 && i2 != -1) {
                this.ctx.beginPath();
                this.ctx.moveTo(this.point[i1].x, this.point[i1].y);
                this.ctx.lineTo(this.point[i2].x, this.point[i2].y);
                this.ctx.stroke();
            }
        }
    }

    draw_cursol() {
        let edit_mode = this.mode[this.mode.qa].edit_mode;
        /*cursol*/
        if (((edit_mode === "number" && !this.number_multi_enabled()) || edit_mode === "symbol") && this.point[this.cursol]) {
            set_line_style(this.ctx, 99);
            if (edit_mode === "symbol" && this.panel_shown && !pu.onoff_symbolmode_list[pu.mode[this.mode.qa].symbol[0]]) {
                this.ctx.strokeStyle = Color.BLUE_DARK_VERY;
            }
            this.ctx.fillStyle = Color.TRANSPARENTBLACK;
            let submode = this.mode[this.mode.qa][edit_mode][0];
            if (edit_mode === "number" && (submode === "3" || submode === "9")) {
                if (this.cursolS && this.point[this.cursolS]) {
                    this.draw_polygon(this.ctx, this.point[this.cursolS].x, this.point[this.cursolS].y, 0.2, 4, 45);
                } else {
                    this.default_cursol();
                }
            } else if (this.draw_edges) {
                this.draw_polygon(this.ctx, this.point[this.cursol].x, this.point[this.cursol].y, 0.2, 4, 45);
            } else {
                this.default_cursol();
            }
        }
    }

    default_cursol() {
        this.ctx.beginPath();
        this.ctx.moveTo(this.point[this.point[this.cursol].surround[0]].x, this.point[this.point[this.cursol].surround[0]].y);
        for (var j = 1; j < this.point[this.cursol].surround.length; j++) {
            this.ctx.lineTo(this.point[this.point[this.cursol].surround[j]].x, this.point[this.point[this.cursol].surround[j]].y);
        }
        this.ctx.closePath();
        this.ctx.stroke();
        this.ctx.fill();
    }

    draw_conflicts() {
        let keys = this.conflict_cells;
        for (var k = 0; k < keys.length; k++) {
            var i = keys[k];
            set_surface_style(this.ctx, 100);
            this.ctx.beginPath();
            this.ctx.moveTo(this.point[this.point[i].surround[0]].x, this.point[this.point[i].surround[0]].y);
            for (var j = 1; j < this.point[i].surround.length; j++) {
                this.ctx.lineTo(this.point[this.point[i].surround[j]].x, this.point[this.point[i].surround[j]].y);
            }
            this.ctx.closePath();
            this.ctx.fill();
            this.ctx.stroke();
        }
    }

    draw_selection() {
        let edit_mode = this.mode[this.mode.qa].edit_mode;
        if (edit_mode === "sudoku" || this.number_multi_enabled() || edit_mode === "multicolor" ||
            (edit_mode === "cage" && this.mode[this.mode.qa].cage[0] === "1")) {
            // [ZW] removing this for now, preventing escape to clear selection, not sure what the purpose is
            // since we dont want single cell highlighed while in killer submode
            // if (this.selection.length === 0 && this.mode[this.mode.qa].edit_mode === "sudoku") {
            //    // check if cursor is in centerlist, to avoid border/edge case
            //    let cursorexist = this.centerlist.indexOf(this.cursol);
            //    if (cursorexist !== -1) {
            //        this.selection.push(this.cursol);
            //    }
            // }
            this.ctx.shadowBlur = 10;
            this.ctx.shadowColor = Color.ORANGE_TRANSPARENT;
            let irregular = false;
            let total_radius, radius;
            let offset = 3.7;

            let regulars = ["square", "hex", "tri", "pyramid", "iso", "cairo_pentagonal", "sudoku", "kakuro", "tetrakis_square", "deltaoidal_trihexagonal"];
            set_line_style(this.ctx, 101);

            if (regulars.indexOf(this.gridtype) !== -1 && !!this.selection[0]) { // If all cells are the same shape, no need to recompute
                let stop = false;
                for (var k of this.selection) {
                    if (this.point[k].type == 0 && !stop) {
                        total_radius = Math.sqrt((this.point[k].x - ((this.point[this.point[k].surround[0]].x) + (this.point[this.point[k].surround[1]].x)) * 0.5) ** 2 +
                            (this.point[k].y - ((this.point[this.point[k].surround[0]].y) + (this.point[this.point[k].surround[1]].y)) * 0.5) ** 2);
                        radius = (total_radius - offset) / total_radius;
                        stop = true;
                    }
                }
            } else {
                irregular = true;
            }

            for (var k of this.selection) {
                if (this.point[k].type !== 0) { // Edge or Vertex
                    this.ctx.fillStyle = Color.TRANSPARENTBLACK;
                    this.ctx.lineWidth = 2;

                    this.draw_circle(this.ctx, this.point[k].x, this.point[k].y, 0.15);
                } else { // Standard Cell
                    let cell = this.point[k];
                    if (irregular) {
                        total_radius = Math.sqrt((cell.x - ((this.point[cell.surround[0]].x) + (this.point[cell.surround[1]].x)) * 0.5) ** 2 +
                            (cell.y - ((this.point[cell.surround[0]].y) + (this.point[cell.surround[1]].y)) * 0.5) ** 2);
                        radius = (total_radius - offset) / total_radius;
                    }

                    this.ctx.beginPath();
                    this.ctx.moveTo(cell.x * (1 - radius) + this.point[cell.surround[0]].x * radius,
                        cell.y * (1 - radius) + this.point[cell.surround[0]].y * radius);

                    for (var j = 0; j < cell.surround.length - 1; j++) {
                        this.ctx.lineTo(cell.x * (1 - radius) + this.point[cell.surround[j + 1]].x * radius,
                            cell.y * (1 - radius) + this.point[cell.surround[j + 1]].y * radius);
                    }
                    this.ctx.closePath();
                    if (this.selection_fill) { // caneff: the solve page fills a selected cell (#200); engine_bridge.js sets the colour
                        const outline_shadow = this.ctx.shadowColor; // the shadow set for the outline's glow would tint the fill
                        this.ctx.shadowColor = Color.TRANSPARENTBLACK;
                        this.ctx.fillStyle = this.selection_fill;
                        this.ctx.fill();
                        this.ctx.shadowColor = outline_shadow;
                    }
                    this.ctx.stroke();
                }
            }

            this.ctx.shadowBlur = 0;
            this.ctx.shadowColor = Color.TRANSPARENTBLACK;
        }
    }

    draw_cage(pu) {
        let r = 0.17;
        // Below are the list of grids that will "smartly" combine corners to draw
        let smarts = ["tri", "tetrakis_square", "deltoidal_trihexagonal", "penrose_P3", "rhombitrihexagonal"];
        if (smarts.indexOf(this.gridtype) === -1) {
            for (var i in this[pu].cage) {
                var i1 = i.split(",")[0];
                var i2 = i.split(",")[1];
                // Corners in same cell, simply connect them with a line
                if (this.point[i1].neighbor[0] == this.point[i2].neighbor[0]) {
                    set_line_style(this.ctx, this[pu].cage[i]);
                    if (this.custom_colors_on && this[pu + "_col"].cage[i]) {
                        this.ctx.strokeStyle = this[pu + "_col"].cage[i];
                    }
                    let p1 = this.get_cage_coordinates(i1, r);
                    let p2 = this.get_cage_coordinates(i2, r);
                    let intersect = [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2];
                    this.ctx.beginPath();
                    this.ctx.moveTo(intersect[0], intersect[1]);
                    this.ctx.lineTo(p1[0], p1[1]);
                    this.ctx.stroke();
                    this.ctx.beginPath();
                    this.ctx.moveTo(intersect[0], intersect[1]);
                    this.ctx.lineTo(p2[0], p2[1]);
                    this.ctx.stroke();
                }
                // Corners in adjacent cells, find intersection of the side lines and connect corners to intersection
                else {
                    if (this.point[i1].surround[0] != this.point[i2].surround[0]) {
                        // If this is printed, something has gone wrong
                        console.log("Cage corners that should not be connected are connected");
                        continue;
                    }
                    let vertex = this.point[i1].surround[0];
                    // The corners are next to a pair of edges within their cell. If two corners are connected and are in different cells, the line should pass
                    // through one of these edge (same for both corners). Find the other edge of the pair (different for both corners), find the other vertex
                    // that is incident to that edge and find the corner that corresponds to that other vertex and face combination
                    let k1 = 0;
                    let k2 = 0;
                    for (let j = 0; j < this.point[vertex].edge_to_vertex.length; j++) {
                        if (this.point[this.point[vertex].edge_to_vertex[j]].neighbor.includes(this.point[i1].neighbor[0]) &&
                            !this.point[this.point[vertex].edge_to_vertex[j]].neighbor.includes(this.point[i2].neighbor[0])) {
                            k1 = this.point[this.point[vertex].edge_to_vertex[j]].edge_to_vertex.filter(v => v != vertex)[0];
                        }
                        if (this.point[this.point[vertex].edge_to_vertex[j]].neighbor.includes(this.point[i2].neighbor[0]) &&
                            !this.point[this.point[vertex].edge_to_vertex[j]].neighbor.includes(this.point[i1].neighbor[0])) {
                            k2 = this.point[this.point[vertex].edge_to_vertex[j]].edge_to_vertex.filter(v => v != vertex)[0];
                        }
                    }
                    let j1 = this.corner_table[this.point[i1].neighbor[0]][k1];
                    let j2 = this.corner_table[this.point[i2].neighbor[0]][k2];
                    // i1-j1 and i2-j2 can define lines. Find the intersection of both lines, and connect the intersection to i1, then the intersection to i2
                    let pi1 = this.get_cage_coordinates(i1, r);
                    let pi2 = this.get_cage_coordinates(i2, r);
                    let pj1, pj2, denom;
                    let skip = false;
                    let intersect = [];
                    if (!this.point[j1] || !this.point[j2]) {
                        // Cannot find the other points for some reason
                        skip = true;
                        denom = 0;
                    }
                    if (!skip) {
                        pj1 = this.get_cage_coordinates(j1, r);
                        pj2 = this.get_cage_coordinates(j2, r);
                        denom = ((pj2[1] - pi2[1]) * (pj1[0] - pi1[0])) - ((pj2[0] - pi2[0]) * (pj1[1] - pi1[1]));
                    }
                    if (Math.abs(denom) < 0.0001) {
                        // Undefined intersection, just take midpoint
                        intersect = [(pi1[0] + pi2[0]) / 2, (pi1[1] + pi2[1]) / 2];
                    } else {
                        let deltY = pi1[1] - pi2[1];
                        let deltX = pi1[0] - pi2[0];
                        let numer = ((pj2[0] - pi2[0]) * deltY) - ((pj2[1] - pi2[1]) * deltX);
                        let coeff = numer / denom;
                        intersect = [pi1[0] + (coeff * (pj1[0] - pi1[0])), pi1[1] + (coeff * (pj1[1] - pi1[1]))];
                    }
                    set_line_style(this.ctx, this[pu].cage[i] + 100);
                    if (this.custom_colors_on && this[pu + "_col"].cage[i]) {
                        this.ctx.strokeStyle = this[pu + "_col"].cage[i];
                    }
                    this.ctx.beginPath();
                    this.ctx.moveTo(pi1[0], pi1[1]);
                    this.ctx.lineTo(intersect[0], intersect[1]);
                    this.ctx.stroke();
                    this.ctx.beginPath();
                    this.ctx.moveTo(pi2[0], pi2[1]);
                    this.ctx.lineTo(intersect[0], intersect[1]);
                    this.ctx.stroke();
                }
            }
        } else {
            let cages = this.process_for_drawing(this.preprocess_cage(this[pu].cage), pu);
            for (let i = 0; i < cages[0].length; i++) {
                let i1 = cages[0][i][0];
                let i2 = cages[0][i][1];
                let key = (Math.min(i1, i2).toString() + "," + Math.max(i1, i2).toString());
                set_line_style(this.ctx, this[pu].cage[key]);
                if (this.custom_colors_on && this[pu + "_col"].cage[key]) {
                    this.ctx.strokeStyle = this[pu + "_col"].cage[key];
                }
                let p1 = this.get_cage_coordinates(i1, r);
                let p2 = this.get_cage_coordinates(i2, r);
                let intersect = [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2];
                this.ctx.beginPath();
                this.ctx.moveTo(intersect[0], intersect[1]);
                this.ctx.lineTo(p1[0], p1[1]);
                this.ctx.stroke();
                this.ctx.beginPath();
                this.ctx.moveTo(intersect[0], intersect[1]);
                this.ctx.lineTo(p2[0], p2[1]);
                this.ctx.stroke();
            }
            for (let i = 0; i < cages[1].length; i++) {
                let s1 = cages[1][i][0];
                let s2 = cages[1][i][1];
                let points = [];
                let key = (Math.min(s1, s2).toString() + "," + Math.max(s1, s2).toString());
                set_line_style(this.ctx, this[pu].cage[key]);
                if (this.custom_colors_on && this[pu + "_col"].cage[key]) {
                    this.ctx.strokeStyle = this[pu + "_col"].cage[key];
                }
                for (let j = 0; j < cages[1][i].length - 1; j++) {
                    let i1 = cages[1][i][j];
                    let i2 = cages[1][i][j + 1];
                    if (this.point[i1].surround[0] != this.point[i2].surround[0]) {
                        // If this is printed, something has gone wrong
                        console.log("Cage corners that should not be connected are connected");
                        continue;
                    }
                    let vertex = this.point[i1].surround[0];
                    // The corners are next to a pair of edges within their cell. If two corners are connected and are in different cells, the line should pass
                    // through one of these edge (same for both corners). Find the other edge of the pair (different for both corners), find the other vertex
                    // that is incident to that edge and find the corner that corresponds to that other vertex and face combination
                    let k1 = 0;
                    let k2 = 0;
                    for (let j = 0; j < this.point[vertex].edge_to_vertex.length; j++) {
                        if (this.point[this.point[vertex].edge_to_vertex[j]].neighbor.includes(this.point[i1].neighbor[0]) &&
                            !this.point[this.point[vertex].edge_to_vertex[j]].neighbor.includes(this.point[i2].neighbor[0])) {
                            k1 = this.point[this.point[vertex].edge_to_vertex[j]].edge_to_vertex.filter(v => v != vertex)[0];
                        }
                        if (this.point[this.point[vertex].edge_to_vertex[j]].neighbor.includes(this.point[i2].neighbor[0]) &&
                            !this.point[this.point[vertex].edge_to_vertex[j]].neighbor.includes(this.point[i1].neighbor[0])) {
                            k2 = this.point[this.point[vertex].edge_to_vertex[j]].edge_to_vertex.filter(v => v != vertex)[0];
                        }
                    }
                    let j1 = this.corner_table[this.point[i1].neighbor[0]][k1];
                    let j2 = this.corner_table[this.point[i2].neighbor[0]][k2];
                    // i1-j1 and i2-j2 can define lines. Find the intersection of both lines, and connect the intersection to i1, then the intersection to i2
                    let pi1 = this.get_cage_coordinates(i1, r);
                    let pi2 = this.get_cage_coordinates(i2, r);
                    let pj1 = this.get_cage_coordinates(j1, r);
                    let pj2 = this.get_cage_coordinates(j2, r);
                    let intersect = [];

                    let denom = ((pj2[1] - pi2[1]) * (pj1[0] - pi1[0])) - ((pj2[0] - pi2[0]) * (pj1[1] - pi1[1]));
                    if (Math.abs(denom) < 0.0001) {
                        // Undefined intersection, just take midpoint
                        intersect = [(pi1[0] + pi2[0]) / 2, (pi1[1] + pi2[1]) / 2];
                    } else {
                        let deltY = pi1[1] - pi2[1];
                        let deltX = pi1[0] - pi2[0];
                        let numer = ((pj2[0] - pi2[0]) * deltY) - ((pj2[1] - pi2[1]) * deltX);
                        let coeff = numer / denom;
                        intersect = [pi1[0] + (coeff * (pj1[0] - pi1[0])), pi1[1] + (coeff * (pj1[1] - pi1[1]))];
                    }
                    if (j === 0) {
                        points.push(pi1);
                    }
                    points.push(intersect);
                    if (j === cages[1][i].length - 2) {
                        points.push(pi2);
                    }
                }
                if (points.length == 3) {
                    this.ctx.beginPath();
                    this.ctx.moveTo(points[1][0], points[1][1]);
                    this.ctx.lineTo(points[0][0], points[0][1]);
                    this.ctx.stroke();
                    this.ctx.beginPath();
                    this.ctx.moveTo(points[1][0], points[1][1]);
                    this.ctx.lineTo(points[2][0], points[2][1]);
                    this.ctx.stroke();
                } else {
                    for (let j = 0; j < points.length - 1; j++) {
                        let p1 = points[j];
                        let p2 = points[j + 1];
                        if (j === 0) {
                            this.ctx.beginPath();
                            this.ctx.moveTo(p1[0], p1[1]);
                            this.ctx.lineTo(p2[0], p2[1]);
                            this.ctx.stroke();
                        } else if (j === points.length - 2) {
                            this.ctx.beginPath();
                            this.ctx.moveTo(p2[0], p2[1]);
                            this.ctx.lineTo(p1[0], p1[1]);
                            this.ctx.stroke();
                        } else {
                            let intersect = [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2];
                            this.ctx.beginPath();
                            this.ctx.moveTo(p1[0], p1[1]);
                            this.ctx.lineTo(intersect[0], intersect[1]);
                            this.ctx.stroke();
                            this.ctx.beginPath();
                            this.ctx.moveTo(p2[0], p2[1]);
                            this.ctx.lineTo(intersect[0], intersect[1]);
                            this.ctx.stroke();
                        }
                    }
                }
            }
        }
    }

    get_cage_coordinates(corner, radius) {
        let regulars = ["square", "hex", "tri", "pyramid", "iso", "cairo_pentagonal", "sudoku", "kakuro", "tetrakis_square", "deltoidal_trihexagonal", "penrose_P3"];
        let cell = this.point[corner].neighbor[0];
        let vertex = this.point[corner].surround[0];
        if (regulars.indexOf(this.gridtype) !== -1) {
            return [radius * this.point[cell].x + (1 - radius) * this.point[vertex].x, radius * this.point[cell].y + (1 - radius) * this.point[vertex].y];
        }
        let inward = [this.point[vertex].x - this.point[cell].x, this.point[vertex].y - this.point[cell].y];
        let length = Math.sqrt(inward[0] ** 2 + inward[1] ** 2);
        inward = [inward[0] / length, inward[1] / length];

        return [this.point[vertex].x - 0.5 * radius * this.size * inward[0], this.point[vertex].y - 0.5 * radius * this.size * inward[1]];
    }

    // Given a cage state, split the state into paths and loops so cages can be drawn "smartly". Unused for now
    preprocess_cage(cage) {
        let output = [];
        let neighbors = [];
        for (var i in cage) {
            if (!neighbors[i.split(",")[0]])
                neighbors[i.split(",")[0]] = []
            if (!neighbors[i.split(",")[1]])
                neighbors[i.split(",")[1]] = []
            neighbors[i.split(",")[0]].push(i.split(",")[1]);
            neighbors[i.split(",")[1]].push(i.split(",")[0]);
        }

        for (var i in neighbors) {
            let children = [];
            if (neighbors[i].length > 2) {
                children.push(i);
                while (children.length > 0) {
                    let subchildren = [];
                    while (children.length > 0) {
                        let j = children.shift();
                        if (!!neighbors[j]) {
                            for (let k = 0; k < neighbors[j].length; k++) {
                                let neighbor = neighbors[j][k]
                                output.push([Math.min(neighbor, j), Math.max(neighbor, j)]);
                                this.remove_from_array(neighbors[neighbor], j);
                                if (neighbors[neighbor].length > 1)
                                    subchildren.push(neighbor);
                            }
                            neighbors[j] = [];
                        }
                    }
                    children = subchildren;
                }
            }
        }

        for (var i in neighbors) {
            let path = [];
            if (neighbors[i].length == 1) {
                let j = i;
                while (!!neighbors[j]) {
                    path.push(parseInt(j));
                    let k = neighbors[j][0];
                    neighbors[j] = [];
                    this.remove_from_array(neighbors[k], j);
                    j = k;
                }
                output.push(path);
            }
        }

        for (var i in neighbors) {
            let path = [];
            if (neighbors[i].length == 2) {
                let j = i;
                while (!!neighbors[j]) {
                    path.push(parseInt(j));
                    let k = neighbors[j][0];
                    neighbors[j] = [];
                    this.remove_from_array(neighbors[k], j);
                    j = k;
                }
                output.push(path);
            }
        }
        return output;
    }


    remove_from_array(arr, val) {
        if (!!arr) {
            if (arr.indexOf(val) !== -1) {
                arr.splice(arr.indexOf(val), 1);
            }
        }
    }


    process_for_drawing(cage, pu) {
        let output = [];
        output[0] = []; // Inside the same cell
        output[1] = []; // Not inside the same cell, with same style grouped
        for (let i = 0; i < cage.length; i++) {
            let temp = [];
            let style = -1;
            if (cage[i][0] == cage[i][cage[i].length - 1]) /* Loop */ {
                let offset = -1;
                for (let j = 0; j < cage[i].length - 1; j++) /* Find the first pair of corner in same cell */ {
                    if (this.point[cage[i][j]].neighbor[0] == this.point[cage[i][(j + 1)]].neighbor[0]) {
                        offset = offset === -1 ? j : offset;
                    }
                }
                if (offset === -1) /* This must be a loop around a vertex, put everything separately */{
                    for (let j = 0; j < cage[i].length - 1; j++) {
                        if (this.point[cage[i][j]].neighbor == this.point[cage[i][j + 1]].neighbor) {
                            output[0].push([cage[i][j], cage[i][j + 1]]);
                        } else {
                            output[1].push([cage[i][j], cage[i][j + 1]]);
                        }
                    }
                } else {
                    for (let j = 0; j < cage[i].length - 1; j++) /* Found a candidate to offset, since it is a loop we can start anywhere */ {
                        let k1 = (j + offset) % (cage[i].length - 1);
                        let k2 = (j + offset + 1) % (cage[i].length - 1);
                        if (this.point[cage[i][k1]].neighbor[0] == this.point[cage[i][k2]].neighbor[0]) /* Same cell */{
                            if (temp.length > 0)
                                output[1].push(temp);
                            temp = [];
                            style = -1;
                            output[0].push([cage[i][k1], cage[i][k2]]);
                        } else {
                            let key = (Math.min(cage[i][k1], cage[i][k2]).toString() + "," + Math.max(cage[i][k1], cage[i][k2]).toString());
                            let current_style = this[pu].cage[key] + 100;
                            if (this.custom_colors_on && this[pu + "_col"].cage[key]) {
                                current_style = this[pu + "_col"].cage[key];
                            }
                            if (style === -1) /* temp must be empty */{
                                style = current_style;
                                temp.push(cage[i][k1]);
                                temp.push(cage[i][k2]);
                            } else if (style === current_style) /* Same style, combine */{
                                temp.push(cage[i][k2]);
                            } else {
                                style = current_style;
                                output[1].push(temp);
                                temp = [];
                                temp.push(cage[i][k1]);
                                temp.push(cage[i][k2]);
                            }
                        }
                    }
                    if (temp.length > 0)
                        output[1].push(temp);
                }
            } else {
                for (let j = 0; j < cage[i].length - 1; j++) {
                    if (this.point[cage[i][j]].neighbor[0] == this.point[cage[i][j + 1]].neighbor[0]) {
                        if (temp.length > 0)
                            output[1].push(temp);
                        temp = [];
                        style = -1;
                        output[0].push([cage[i][j], cage[i][j + 1]]);
                    } else {
                        let key = (Math.min(cage[i][j], cage[i][j + 1]).toString() + "," + Math.max(cage[i][j], cage[i][j + 1]).toString());
                        let current_style = this[pu].cage[key] + 100;
                        if (this.custom_colors_on && this[pu + "_col"].cage[key]) {
                            current_style = this[pu + "_col"].cage[key];
                        }
                        if (style === -1) {
                            style = current_style;
                            temp.push(cage[i][j]);
                            temp.push(cage[i][j + 1]);
                        } else if (style === current_style) {
                            temp.push(cage[i][j + 1]);
                        } else {
                            style = current_style;
                            output[1].push(temp);
                            temp = [];
                            temp.push(cage[i][j]);
                            temp.push(cage[i][j + 1]);
                        }
                    }
                }
                if (temp.length > 0)
                    output[1].push(temp);
            }
        }
        return output;
    }

    // caneff: shows no popup (#911). `newly_solved` is true only for the call that solved the board.
    check_solution() {
        let newly_solved = false;
        if (!this.multisolution) {
            if (this.solution) {
                var text = JSON.stringify(this.make_solution());
                let conflict = this.check_conflict(text);
                if (!conflict) {
                    if (text === this.solution && this.sol_flag === 0) {
                        sw_timer.pause();
                        newly_solved = true;
                        // this.mouse_mode = "out";
                        // this.mouseevent(0, 0, 0);
                        this.sol_flag = 1;
                    } else if (text != this.solution && this.sol_flag === 1) { // If the answer changes, check again
                        this.sol_flag = 0;
                    }
                } else if (this.sol_flag === 1) {
                    // caneff: a conflict on a solved board leaves it unsolved (#64)
                    this.sol_flag = 0;
                }
                // caneff: no redraw here, so the board is drawn once per redraw (#23)
            }
        } else {
            var text = this.make_solution();
            for (var i = 0; i < this.solution.length; i++) {
                let author_sol = JSON.stringify(this.solution[i]);
                // caneff: an empty author category equals the solver's empty grid, so it would count as solved (#13)
                if (author_sol && this.solution[i].length > 0) {
                    for (var j = 0; j < text.length; j++) {
                        let user_sol = JSON.stringify(text[j]);
                        if (user_sol === author_sol && this.sol_flag === 0) {
                            sw_timer.pause();
                            newly_solved = true;
                            this.sol_flag = 1;
                            i = this.solution.length; // to break the outer for loop
                            break;
                        } else if (user_sol === author_sol && this.sol_flag === 1) {
                            i = this.solution.length; // to break the outer for loop
                            break;
                        }
                    }
                }
                if (i === (this.solution.length - 1) && this.sol_flag === 1) {
                    // If there was any change in the grid and none of the solution matches then reset the flag
                    // last iteration of outer for loop and if sol_flag is still up then it needs to be reset
                    this.sol_flag = 0;
                }
            }
        }
        let message = "";
        if (newly_solved) {
            message = DOMPurify.sanitize(this.share_info.message);
            if (message == "" || message.includes("http-equiv=")) {
                message = Identity.solveDefaultMessage;
            }
        }
        return { solved: this.sol_flag === 1, newly_solved: newly_solved, title: Identity.solveTitle || "", message: message };
    }

    // caneff: the engine API listens for a solve by replacing this (#911).
    solved_notice(verdict) {
    }

    only_alphanumeric(str) {
        return /^[A-Za-z0-9]*$/.test(str);
    }

    get_orientation(direction) {
        // direction 'r' 't' 'l' 'b' right/top/left/bottom
        // vertical reflect does not affect top/bottom orientation and horizontal reflect does not affect left/right orientation
        var b, c;
        if (this.theta === 0) {
            b = [0, 1, 2, 3];
        } else if (this.theta === 90) {
            b = [3, 0, 1, 2];
        } else if (this.theta === 180) {
            b = [2, 3, 0, 1];
        } else if (this.theta === 270) {
            b = [1, 2, 3, 0];
        }
        if (this.reflect[0] === -1 && this.reflect[1] === -1) {
            c = b[0];
            b[0] = b[2];
            b[2] = c;
        } else if (this.reflect[0] === -1 && (direction === 'l' || direction === 'r')) {
            c = b[0];
            b[0] = b[2];
            b[2] = c;
        } else if (this.reflect[1] === -1 && (direction === 't' || direction === 'b')) {
            c = b[0];
            b[0] = b[2];
            b[2] = c;
        }
        return b[2];
    }

    get_customcolor() {
        let customcolor = Puzzle.host.pickedColour(); // caneff: #923
        if (!customcolor) return customcolor;
        return "rgba(" + Math.round(customcolor._r) + "," + Math.round(customcolor._g) + "," + Math.round(customcolor._b) + "," + customcolor._a + ")";
    }

    check_conflict(current_sol) {
        if (this.show_conflicts) {
            // User has disabled conflict detection.
            this.conflict_cells = [];
            this.conflict_cell_values = [];
            return;
        }
        if (this.user_tags) {
            this.conflicts.reset();
            const tags = new Set(this.user_tags);
            if (tags.has('noconflict')) {
                return false;
            }
            if (tags.has('consecutivepairs')) {
                this.conflicts.check_sudoku();
                // check consecutive only if no classic conflict
                if (this.conflict_cells.length === 0) {
                    this.conflicts.check_consecutivepairs();
                }
            } else if (tags.has('consecutive') || tags.has('nonconsecutive')) {
                this.conflicts.check_sudoku();
                // check consecutive only if no classic conflict
                if (this.conflict_cells.length === 0) {
                    this.conflicts.check_consecutive();
                }
            } else if (tags.has('irregular')) {
                this.conflicts.check_irregular();
            } else if (tags.has('alphabet') && tags.has('classic')) {
                this.conflicts.check_sudoku(true);
            } else if (tags.has('classic')) {
                this.conflicts.check_sudoku();
            } else if (tags.has('starbattle')) {
                this.conflicts.check_star_battle();
            } else if (tags.has('tomtom')) {
                this.conflicts.check_tomtom();
            } else if (tags.has('latin')) {
                this.conflicts.check_latin_square();
            }
            this.previous_sol = current_sol;
            if (this.conflict_cells.length !== 0) {
                return true;
            } else {
                return false;
            }
        }
    }

    // caneff: the key a tool's colour is kept under in custom_colors: a Special tool or a Shape has one per sub-mode,
    // every other mode one per style (#866).
    colour_key(mode, submode, style) {
        if (mode === 'special' || mode === 'symbol')
            return 'sub_' + mode + submode;
        if (mode === 'multicolor')
            mode = 'surface';
        return 'st_' + mode + style;
    }

    tool_colour_key() {
        const mode = this.mode[this.mode.qa].edit_mode;
        const [submode, style] = this.mode[this.mode.qa][mode];
        return this.colour_key(mode, submode, style);
    }

    // caneff: the colour the next shape of the current tool gets, or undefined where the tool has no default (#866).
    tool_colour() {
        const mode = this.mode[this.mode.qa].edit_mode;
        const [submode, style] = this.mode[this.mode.qa][mode];
        const key = this.colour_key(mode, submode, style);
        if (this.custom_colors[key] !== undefined)
            return this.custom_colors[key];
        if (mode === 'special')
            return CustomColor.default_special_style_color(submode);
        if (mode === 'symbol')
            return CustomColor.default_symbol_color(submode);
        return CustomColor.default_stylemode_color(key);
    }

    update_customcolor(color) {
        let mode = this.mode[this.mode.qa].edit_mode;
        this.mode[this.mode.qa][mode][2] = color;

        // Save custom color for this submode
        const [submode, style] = this.mode[this.mode.qa][mode];
        let name = this.colour_key(mode, submode, style); // caneff: a Special tool or a Shape keeps its own (#866)
        if (mode === 'multicolor')
            mode = 'surface';
        if (color === null)
            delete this.custom_colors[name];
        else
            this.custom_colors[name] = color;

        if (mode === 'surface')
            setControl('st_surface' + style + '_lb', 'style', 'background-color: ' + color); // caneff: #923

        panel_pu.draw_panel();
    }

    get_surface_color(c) {
        let cc = this.custom_colors['st_surface' + c];
        if (cc === undefined)
            return null;
        return cc;
    }

    version_lt(major, minor, revision) {
        if (this.version[0] < major) return true;
        if (this.version[0] > major) return false;
        if (this.version[1] < minor) return true;
        if (this.version[1] > minor) return false;
        return this.version[2] < revision;
    }

    version_ge(major, minor, revision) {
        return !this.version_lt(major, minor, revision);
    }

    version_gt(major, minor, revision) {
        if (this.version[0] > major) return true;
        if (this.version[0] < major) return false;
        if (this.version[1] > minor) return true;
        if (this.version[1] < minor) return false;
        return this.version[2] > revision;
    }

    version_le(major, minor, revision) {
        return !this.version_gt(major, minor, revision);
    }

}