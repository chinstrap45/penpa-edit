// caneff: only the messages PenpaText.get names, and the mode names; the words of Penpa+'s controls went with its page
const PenpaText = {
    get(key, variable) {
        let returnText = this.dictionary[key] || '';

        if (!variable) {
            return returnText;
        }

        return returnText.replace('$v', variable);
    },
    dictionary: {
        close: 'Close',
        pause_message: "Paused\nClick on \"Start\"\nor \"F4\"",
        puzzlink_row_column: 'Penpa+ does not support grid size greater than $v rows or columns',
        puzzlink_not_supported: 'It currently does not support puzzle type: $v',
        clear_settings_message: 'You must reload the page for the default settings to take effect.',
        display_size_max: 'Display Size must be in the range <h2 class="warn">12-90</h2> It is set to max value.',
        display_size_min: 'Display Size must be in the range <h2 class="warn">12-90</h2> It is set to min value.',
        sudoku_size_unsupported: 'Sorry, sudoku grids of size: $v are not supported',
        puzzlink_import_failed: 'This puzz.link link could not be imported. It may be incomplete or damaged. The board is unchanged.',
        link_load_failed: 'This link could not be loaded. It may be incomplete or damaged.',
        display_size_warning: 'Display size must be in the range <h2 class="warn">12-90</h2>',
        invalid_url: "Error: Invalid URL",
        size_warning_square: 'Rows/Columns Size must be in the range <h2 class="warn">1-$v</h2>',
        size_warning_kakuro: 'Rows/Columns Size must be in the range <h2 class="warn">1-$v</h2>',
        size_warning_generic: 'Side Size must be in the range <h2 class="warn">1-$v</h2>',
        order_warning_generic: 'Order must be in the range <h2 class="warn">3-$v</h2>',
        rotational_asymmetry_warning_generic: 'Rotational asymmetry must be in the range <h2 class="warn">0-$v</h2> for this order'
    },

    modes: {
        EN: ["Surface", "Multicolor",
            "Line Normal", "Line Diagonal", "Line Free", "Line Middle", "Line Helper",
            "Edge Normal", "Edge Diagonal", "Edge Free", "Edge Helper", "Edge Erase",
            "Wall",
            "Move All",
            "Number Normal", "Number L", "Number M", "Number S", "Candidates", "Number 1/4", "Number Side",
            "Sudoku Normal", "Sudoku Corner", "Sudoku Centre",
            "Shape",
            "Special", "Thermo", "Sudoku Arrow",
            "Composite"
        ],
        mapping: ["surface", "multicolor",
            "sub_line1", "sub_line2", "sub_line3", "sub_line5", "sub_line4",
            "sub_lineE1", "sub_lineE2", "sub_lineE3", "sub_lineE4", "sub_lineE5",
            "wall",
            "sub_move1",
            "sub_number1", "sub_number10", "sub_number6", "sub_number5", "sub_number7", "sub_number3", "sub_number9",
            "sub_sudoku1", "sub_sudoku2", "sub_sudoku3",
            "symbol",
            "special", "sub_specialthermo", "sub_specialarrows",
            "combi"
        ]
    }
};
