// caneff: only the messages PenpaText.get names, and the mode names; the words of Penpa+'s controls went with its page
const PenpaText = {
    get(key, variable) {
        const entry = this.dictionary[key] || {};
        let returnText = entry[UserSettings.app_language] || entry.EN || '';

        if (!variable) {
            return returnText;
        }

        return returnText.replace('$v', variable);
    },
    dictionary: {
        close: {EN: 'Close', JP: '閉じる', ZH: '关闭'},
        show: {EN: 'Show', JP: '表示', ZH: '显示'},
        hide: {EN: 'Hide', JP: '隠す', ZH: '隐藏'},
        pause_message: {
            JP: "ポーズ中\n\"スタート\"をクリック\nまたは\"F4\"",
            EN: "Paused\nClick on \"Start\"\nor \"F4\"",
            ZH: "已暂停\n点击\"开始\"\n或按\"F4\""
        },
        puzzlink_row_column: {
            EN: 'Penpa+ does not support grid size greater than $v rows or columns',
            JP: 'Penpa+は $v 行を超えるサイズに対応していません。',
            ZH: 'Penpa+ 不支持大于 $v 行/列的盘面尺寸。'
        },
        puzzlink_not_supported: {
            EN: 'It currently does not support puzzle type: $v',
            JP: 'パズル種 $v には現在対応していません。',
            ZH: '谜题类型 $v 目前暂不支持。'
        },
        clear_settings_message: {
            EN: 'You must reload the page for the default settings to take effect.',
            JP: '初期設定を有効にするには、ページを再読み込みしてください。',
            ZH: '已重置至初始设置，刷新界面以生效。'
        },
        display_size_max: {
            EN: 'Display Size must be in the range <h2 class="warn">12-90</h2> It is set to max value.',
            JP: '表示サイズは以下の範囲です <h2 class=warn">12-90</h2>" 上限に設定されました。',
            ZH: '显示大小必须介于 <h2 class="warn">12-90</h2> 之间，已设置为最大值。'
        },
        display_size_min: {
            EN: 'Display Size must be in the range <h2 class="warn">12-90</h2> It is set to min value.',
            JP: '表示サイズは以下の範囲です <h2 class=warn">12-90</h2>" 下限に設定されました。',
            ZH: '显示大小必须介于 <h2 class="warn">12-90</h2> 之间，已设置为最小值。'
        },
        sudoku_size_unsupported: {
            EN: 'Sorry, sudoku grids of size: $v are not supported',
            JP: '数独サイズ: $vには対応していません。',
            ZH: '不支持大小为 $v 的数独盘面'
        },
        f2_title: {
            EN: 'Are you sure to switch to Editing Mode?',
            JP: '編集モードに切り替えますか？',
            ZH: '确定切换到编辑模式？'
        },
        f2_body: {
            EN: 'You have pressed F2. You can either Cancel or later press F3 to switch back to Solving Mode.',
            JP: 'F2キーが入力されました。キャンセルするかF3キーを押すことで解答モードに切り替えることができます。',
            ZH: '您摁下了F2。您可以取消本次操作或在稍后摁下F3返回解答模式。'
        },
        f2_confirm: {
            EN: 'Yes, switch',
            JP: 'はい、切り替えます。',
            ZH: '确定切换'
        },
        f3_title: {
            EN: 'Are you sure to switch to Solving Mode?',
            JP: '解答モードに切り替えますか？',
            ZH: '确定切换到解答模式？'
        },
        solution_incorrect_main: {
            EN: Identity.incorrectMessage
        },
        puzzlink_import_failed: { // caneff: EN only; get() falls back to it
            EN: 'This puzz.link link could not be imported. It may be incomplete or damaged. The board is unchanged.'
        },
        link_load_failed: { // caneff: EN only; get() falls back to it
            EN: 'This link could not be loaded. It may be incomplete or damaged.'
        },
        display_size_warning: {
            EN: 'Display size must be in the range <h2 class="warn">12-90</h2>',
            JP: '表示サイズは以下の範囲です <h2 class="warn">12-90</h2>',
            ZH: '显示大小必须处于以下范围内 <h2 class="warn">12-90</h2>'
        },
        invalid_url: {
            EN: "Error: Invalid URL",
            JP: 'エラー：不正なURLです',
            ZH: '错误：无效的链接'
        },
        size_warning_square: {
            EN: 'Rows/Columns Size must be in the range <h2 class="warn">1-$v</h2>',
            JP: 'タテヨコの大きさは以下の範囲です <h2 class="warn">1-$v</h2>',
            ZH: '盘面尺寸取值必须在<h2 class="warn">1-$v</h2>范围内'
        },
        size_warning_kakuro: {
            EN: 'Rows/Columns Size must be in the range <h2 class="warn">1-$v</h2>',
            JP: 'タテヨコの大きさは以下の範囲です <h2 class="warn">1-$v</h2>',
            ZH: '盘面尺寸取值必须在<h2 class="warn">1-$v</h2>范围内'
        },
        size_warning_generic: {
            EN: 'Side Size must be in the range <h2 class="warn">1-$v</h2>',
            JP: '一辺の大きさは以下の範囲です <h2 class="warn">1-$v</h2>',
            ZH: '盘面尺寸取值必须在<h2 class="warn">1-$v</h2>范围内'
        },
        order_warning_generic: {
            EN: 'Order must be in the range <h2 class="warn">3-$v</h2>',
            JP: '注文は範囲内でなければなりません <h2 class="warn">3-$v</h2>',
            ZH: '盘面阶数取值必须在<h2 class="warn">3-$v</h2>范围内'
        },
        rotational_asymmetry_warning_generic: {
            EN: 'Rotational asymmetry must be in the range <h2 class="warn">0-$v</h2> for this order',
            JP: '回転非対称性は範囲内でなければならない <h2 class="warn">0-$v</h2> この注文について',
            ZH: '旋转不对称性取值必须在<h2 class="warn">0-$v</h2>范围内'
        }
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
        JP: ["黒マス", "多色",
            "線 通常", "線 対角線", "線 自由線", "線 中線", "線 補助x",
            "辺 通常", "辺 対角線", "辺 自由線", "辺 補助x", "辺 枠消",
            "壁",
            "移動 全",
            "数字 通常", "数字 大", "数字 中", "数字 小", "数字 候補", "数字 1/4", "数字 辺",
            "数独 通常", "数独 角", "数独 中央",
            "記号",
            "特殊", "サーモ", "数独 アロー",
            "複合"
        ],
        ZH: ["涂色", "多色",
            "线 常规", "线 对角线", "线 自由绘制", "线 中心线", "线 x标记",
            "边 常规", "边 对角线", "边 自由绘制", "边 x标记", "边 清除",
            "墙",
            "移动 全部",
            "数字 常规", "数字 大", "数字 中", "数字 小", "数字 候选数", "数字 1/4", "数字 边缘",
            "数独 常规", "数独 角", "数独 中央",
            "形状",
            "特殊", "温度计", "数独箭头",
            "复合"],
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
