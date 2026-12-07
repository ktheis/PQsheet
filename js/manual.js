// js/manual.js - Interactive User Manual tab for PQsheet (Basic + Advanced disclosure & live examples)
(function (root, factory) {
    if (typeof exports === 'object' && typeof module !== 'undefined') {
        var Calculator = require('./calculator');
        module.exports = factory(Calculator);
    } else {
        root.Manual = factory(root.Calculator);
    }
}(typeof self !== 'undefined' ? self : this, function (Calculator) {
    'use strict';

    function escapeHtml(str) {
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function stripLeadingHr(html) {
        return (html || '').replace(/^\s*<hr\s*\/?>\s*/i, '');
    }

    /**
     * Evaluate a list of example rows sequentially (or independently if independent=true)
     * using the live Calculator engine, returning rendered HTML for each row.
     */
    function renderExampleTableHtml(example) {
        var rows = example.rows || [];
        var independent = !!example.independent;
        var state = new Calculator.State();
        var fullCodeParts = [];
        var tbodyRows = [];

        for (var i = 0; i < rows.length; i++) {
            var rowCode = rows[i];
            fullCodeParts.push(rowCode);
            var runState = independent ? new Calculator.State() : state;
            var outputHtml = '';
            try {
                var res = Calculator.calc(runState, rowCode);
                if (!independent) {
                    state = res.state;
                }
                outputHtml = stripLeadingHr(res.verbose_work);
            } catch (e) {
                outputHtml = '<div style="color:red;">' + escapeHtml(e.message) + '</div>';
            }

            tbodyRows.push(
                '<tr>' +
                    '<td class="manual-ex-input"><pre>' + escapeHtml(rowCode) + '</pre></td>' +
                    '<td class="manual-ex-output">' + outputHtml + '</td>' +
                '</tr>'
            );
        }

        var fullCode = example.tryCode || fullCodeParts.join('\n');
        var captionHtml = example.caption
            ? '<span class="manual-ex-caption">' + escapeHtml(example.caption) + '</span>'
            : '<span></span>';
        var btnLabel = example.buttonLabel || 'Try in Calculator';

        return (
            '<div class="manual-example-block">' +
                '<div class="manual-example-toolbar">' +
                    captionHtml +
                    '<button type="button" class="manual-try-btn" data-code="' + escapeHtml(fullCode) + '">' + escapeHtml(btnLabel) + '</button>' +
                '</div>' +
                '<table class="manual-example-table">' +
                    '<thead><tr><th>Input</th><th>PQsheet Output</th></tr></thead>' +
                    '<tbody>' + tbodyRows.join('') + '</tbody>' +
                '</table>' +
            '</div>'
        );
    }

    /**
     * Manual sections matching the 12-section Table of Contents.
     * Each section has:
     *  - id, number, title, shortTitle
     *  - basicHtml: narrative + static markup (always visible)
     *  - basicExamples: live-evaluated input/output tables with Try buttons
     *  - advancedHtml: advanced narrative + tables (hidden behind toggle)
     *  - advancedExamples: live-evaluated advanced examples
     */
    var SECTIONS = [
        {
            id: 'sec-intro',
            number: 1,
            title: 'Introduction: From PQcalc to PQsheet',
            shortTitle: 'Introduction',
            basicHtml:
                '<p><strong>PQsheet</strong> is a 100% offline physical-quantity calculator and unit-aware spreadsheet designed for science education, laboratory work, and quantitative problem solving. Like its predecessor <strong>PQcalc</strong> (where <em>PQ</em> stands for <em>physical quantities</em>), it tracks units, significant figures, and uncertainties automatically as you work through a problem step by step.</p>' +
                '<p>A typical workflow has three steps:</p>' +
                '<ol>' +
                    '<li><strong>Set up &amp; solve</strong> a single worked example in the <strong>Calculator</strong> tab using named quantities, units, and formulas.</li>' +
                    '<li><strong>Expand to a table</strong> in the <strong>Spreadsheet</strong> tab with one click, entering additional trials or datasets in any compatible units.</li>' +
                    '<li><strong>Export</strong> your calculation logbook or publication-ready IUPAC tables (Markdown, HTML, or PDF).</li>' +
                '</ol>' +
                '<p>Throughout this manual, every example shows the exact commands on the left and the live PQsheet output on the right. Click <strong>Try in Calculator</strong> on any example to copy its commands straight into the Calculator input box so you can run, explore, or modify them.</p>',
            basicExamples: [
                {
                    caption: 'Quick start: worked dilution calculation',
                    rows: [
                        'c1 = ?\nc2 = 3.24 mM\nV1 = 19.2 mL\nV2 = 132. mL',
                        'c1 = c2 * (V2 / V1)'
                    ]
                }
            ],
            advancedHtml:
                '<h4>What\'s New Since Original PQcalc</h4>' +
                '<ul>' +
                    '<li><strong>100% Offline &amp; Client-Side:</strong> Runs directly in your browser with bundled KaTeX and <code>mhchem</code> fonts—no Python server or internet connection needed.</li>' +
                    '<li><strong>Built-in Chemistry:</strong> Automatic molar masses via <code>M[Formula]</code> from an embedded periodic table, plus clickable chemical reaction equations.</li>' +
                    '<li><strong>Unit-Aware Spreadsheet (PQsheet):</strong> Converts any cleanly named calculation into a multi-row spreadsheet with automatic unit conversion and IUPAC quotient exports.</li>' +
                    '<li><strong>Session Persistence &amp; Undo:</strong> Your calculation and spreadsheet are saved automatically in <code>localStorage</code>, and you can undo steps with <code>Ctrl+Z</code> or the browser Back button.</li>' +
                '</ul>',
            advancedExamples: []
        },
        {
            id: 'sec-quantities',
            number: 2,
            title: 'Entering Quantities & Meaningful Names',
            shortTitle: 'Quantities & Names',
            basicHtml:
                '<p>The basic format for entering a physical quantity is <code>name = number unit</code>. PQsheet tracks significant figures from the digits you type: <code>45.00 s</code> has 4 significant figures, <code>45.0 s</code> has 3, and integers without a decimal point (such as <code>45 s</code> or <code>2 mol</code>) are treated as <strong>exact</strong>. Add a trailing decimal point (e.g. <code>132. mL</code>) when an integer is measured rather than exact.</p>' +
                '<p>You can declare an unknown quantity before solving for it with <code>name = ?</code>. Click any rendered quantity in the output area to paste its name into the input box.</p>' +
                '<h4>Naming Conventions</h4>' +
                '<ul>' +
                    '<li>Names must start with a letter (or <code>[</code> for concentrations) and cannot contain spaces outside brackets.</li>' +
                    '<li><strong>Avoiding unit/function collisions:</strong> You cannot use a name that is already a unit or function (such as <code>A</code>, <code>m</code>, <code>s</code>, <code>V</code>, or <code>log</code>). Add a trailing underscore (e.g. <code>A_</code>, <code>V_</code>)—the underscore is hidden in the formatted output.</li>' +
                    '<li><strong>Subscripts:</strong> Use an underscore (<code>v_t</code>), or a single letter followed by digits (<code>v0</code>). Multiple underscores produce comma-separated subscripts (<code>v_x_y</code>).</li>' +
                    '<li><strong>Chemical markup:</strong> Enclose formulas or equations in brackets. Leading brackets are kept (<code>[Ca^2+]</code>); trailing brackets become chemical subscripts (<code>m[H2O]</code>, <code>K[2NO2 &lt;=&gt; N2O4]</code>). Spaces are allowed inside brackets.</li>' +
                '</ul>',
            basicExamples: [
                {
                    caption: 'Significant figures, exact numbers, and compound units',
                    independent: false,
                    rows: [
                        't1 = 45.00 s\nt2 = 45.0 s\nt3 = 45 s',
                        'v = 3.4 m/s\nR = 8.314 J/(mol K)'
                    ]
                },
                {
                    caption: 'Subscripts, concentrations, and chemical labels',
                    rows: [
                        'v_t = 0\nv0 = 0\nv_x_y = 0',
                        '[Ca^2+] = 0.015 M\nm[H2O] = 18.02 g\nK[2NO2 <=> N2O4] = 1.7e2'
                    ]
                }
            ],
            advancedHtml:
                '<h4>Explicit Uncertainties</h4>' +
                '<p>If you know a measurement\'s uncertainty (for example, a standard error), enter it in parentheses after the last digit: <code>m = 2.423(7) g</code> means \\(2.423 \\pm 0.007\\ \\mathrm{g}\\).</p>' +
                '<h4>Redefining Quantities &amp; Unnamed Expressions</h4>' +
                '<ul>' +
                    '<li>If you assign a new value to an existing quantity name, PQsheet updates it and displays a green warning. Set <code>__allowupdate__ = 1</code> to suppress that warning.</li>' +
                    '<li>If you type an expression without <code>name =</code>, PQsheet assigns it to <code>result</code> by default. Set <code>__names__ = 1</code> to require explicit names (unnamed lines are then treated as comments).</li>' +
                    '<li><em>Tip for PQsheet:</em> To turn a calculation into a spreadsheet later, every quantity must have a unique explicit name.</li>' +
                '</ul>',
            advancedExamples: [
                {
                    caption: 'Explicit uncertainties and redefining a quantity',
                    rows: [
                        '__showuncert__ = 1\nm_sample = 2.423(7) g',
                        'm_sample = 2.430(5) g'
                    ]
                }
            ]
        },
        {
            id: 'sec-units',
            number: 3,
            title: 'Units & Unit Conversions',
            shortTitle: 'Units & Conversions',
            basicHtml:
                '<p>PQsheet knows the SI base units (<code>m</code>, <code>s</code>, <code>kg</code>, <code>K</code>, <code>A</code>, <code>mol</code>, <code>Cd</code>), metric prefixes (<code>f</code>, <code>p</code>, <code>n</code>, <code>u</code>/<code>μ</code>, <code>m</code>, <code>k</code>, <code>M</code>, <code>G</code>), derived SI units (<code>N</code>, <code>J</code>, <code>W</code>, <code>Pa</code>, <code>Hz</code>, <code>V</code>, <code>C</code>, <code>Ω</code>), and common scientific units (<code>g</code>, <code>cm</code>, <code>L</code>, <code>M</code> for mol/L, <code>min</code>, <code>h</code>, <code>atm</code>, <code>mmHg</code>, <code>torr</code>, <code>eV</code>, <code>Da</code>, <code>Å</code>, <code>parsec</code>, <code>％</code>, <code>$</code>). Compound units can be written with <code>/</code> and parentheses or negative exponents (<code>m s^-1</code>).</p>' +
                '<p>Two commands convert units:</p>' +
                '<ul>' +
                    '<li><code>quantity using unit</code> — switches the quantity\'s <strong>preferred display unit</strong> for this line and any subsequent calculations that use it (works with built-in units).</li>' +
                    '<li><code>quantity in unit_expression</code> — displays the quantity in any compatible compound or custom-defined unit without changing its stored preference.</li>' +
                '</ul>',
            basicExamples: [
                {
                    caption: 'Automatic unit arithmetic and converting with "using"',
                    rows: [
                        't_total = 3 min + 5. s',
                        't_total using s',
                        'v = 50. m / t_total'
                    ]
                },
                {
                    caption: 'Converting to compound or custom units with "in"',
                    rows: [
                        'd = 120. km\nt = 1.50 h\nspeed = d / t',
                        'speed in m/s',
                        'psi = 1 atm / 14.69595\nP = 2.50 atm\nP in psi'
                    ]
                }
            ],
            advancedHtml:
                '<h4>Temperature Scales &amp; Differences</h4>' +
                '<p>Because Celsius and Fahrenheit have non-zero offsets, convert raw numbers into Kelvin using <code>CtoKscale(value)</code> or <code>FtoKscale(value)</code>. To display a Kelvin temperature back in degrees Celsius, use <code>using °aC</code> (absolute Celsius); for a temperature difference, use <code>using °ΔC</code>.</p>' +
                '<h4>Combining Assignment with <code>using</code> &amp; Spreadsheet Behavior</h4>' +
                '<ul>' +
                    '<li>You can set a preferred unit on a direct quantity assignment (e.g. <code>n_sol = 0.0125 mol using mmol</code>), or on a separate line after a formula (<code>n_sol using mmol</code>).</li>' +
                    '<li>In the <strong>Spreadsheet</strong> tab, <code>using</code> sets the output unit for that column across every row, whereas <code>in</code> lines are display-only and are not turned into columns.</li>' +
                '</ul>',
            advancedExamples: [
                {
                    caption: 'Celsius/Fahrenheit conversions and °aC / °ΔC',
                    rows: [
                        'T1 = CtoKscale(20.0)\nT2 = CtoKscale(37.5)',
                        'T2 using °aC',
                        'ΔT = T2 - T1\nΔT using °ΔC'
                    ]
                }
            ]
        },
        {
            id: 'sec-calc',
            number: 4,
            title: 'Performing Calculations & Functions',
            shortTitle: 'Calculations & Functions',
            basicHtml:
                '<p>Enter formulas as <code>result_name = expression</code> using standard operators: addition (<code>+</code>), subtraction (<code>-</code>), multiplication (<code>*</code> or implicit multiplication like <code>c2 (V2 / V1)</code>), division (<code>/</code>), and exponentiation (<code>^</code>). Physical constants can be inserted directly from the <strong>constants</strong> dropdown.</p>' +
                '<p>The most recent calculation step is displayed in full step-by-step detail (symbolic formula → substituted values with guard digits → final rounded result). Earlier steps automatically collapse to a concise summary so your workspace stays readable.</p>' +
                '<h4>Core Functions</h4>' +
                '<ul>' +
                    '<li><strong>Dimensionless input:</strong> <code>exp(q)</code>, <code>ln(q)</code>, <code>log(q)</code> (base 10), <code>sin(q)</code>, <code>cos(q)</code>, <code>tan(q)</code> (radians).</li>' +
                    '<li><strong>Dimensioned input:</strong> <code>sqrt(q)</code>, <code>abs(q)</code>.</li>' +
                '</ul>',
            basicExamples: [
                {
                    caption: 'Multi-step arithmetic with automatic unit cancellation',
                    rows: [
                        't_a = 0.05 s\nt_b = 52.100 s\ndist = 4.52 m',
                        't_diff = t_b - t_a',
                        'v = dist / (t_a + t_b)'
                    ]
                },
                {
                    caption: 'Logarithms and square roots',
                    rows: [
                        '[H3O+] = 3.2e-4 M\npH = -log([H3O+] / (1 M))',
                        'A_square = 25.0 m^2\nside = sqrt(A_square)'
                    ]
                }
            ],
            advancedHtml:
                '<h4>Additional Built-in Functions</h4>' +
                '<ul>' +
                    '<li><strong>Inverse trigonometry:</strong> <code>asin(q)</code>, <code>acos(q)</code>, <code>atan(q)</code> (dimensionless argument, result in radians).</li>' +
                    '<li><strong>Multi-argument statistics/aggregates (dimensioned):</strong> <code>min(q1, q2, ...)</code>, <code>max(q1, q2, ...)</code>, <code>sum(q1, q2, ...)</code>, <code>avg(q1, q2, ...)</code>.</li>' +
                    '<li><strong>Quadratic solver:</strong> <code>quadp(A, B, C)</code> and <code>quadn(A, B, C)</code> return the two roots of \\(Ax^2 + Bx + C = 0\\) with dimensional consistency checking.</li>' +
                    '<li><strong>Precision inspection:</strong> <code>moredigits(q)</code> shows extra internal digits; <code>uncertainty(q)</code> returns the propagated uncertainty as a quantity.</li>' +
                '</ul>',
            advancedExamples: [
                {
                    caption: 'Averages, quadratic solver, and inspecting precision',
                    rows: [
                        'm1 = 10.12 g\nm2 = 10.18 g\nm3 = 10.15 g\nm_avg = avg(m1, m2, m3)',
                        'x_pos = quadp(1, 0.015, -0.0020)',
                        'u_avg = uncertainty(m_avg)'
                    ]
                }
            ]
        },
        {
            id: 'sec-chemistry',
            number: 5,
            title: 'Chemistry Features',
            shortTitle: 'Chemistry Features',
            basicHtml:
                '<p>PQsheet includes an embedded periodic table of IUPAC atomic weights (with uncertainties) and chemical equation typesetting via <code>mhchem</code>:</p>' +
                '<ul>' +
                    '<li><strong>Automatic molar masses:</strong> Write <code>M[Formula]</code> anywhere in a calculation—such as <code>M[CaCl2]</code>, <code>M[Fe2(SO4)3]</code>, or hydrates like <code>M[CuSO4*5H2O]</code>—and PQsheet automatically computes the molar mass in \\(\\mathrm{g/mol}\\).</li>' +
                    '<li><strong>Species-labeled quantities:</strong> Use brackets like <code>m[CaCl2]</code>, <code>n[CaCl2]</code>, or <code>[H3O+]</code> to keep multi-substance stoichiometry problems unambiguous.</li>' +
                    '<li><strong>Chemical equations:</strong> Start a line with <code>!</code> (e.g. <code>! 2 H2 + O2 -&gt; 2 H2O</code>) to display a typeset reaction equation.</li>' +
                '</ul>',
            basicExamples: [
                {
                    caption: 'Molar mass lookup and stoichiometry',
                    rows: [
                        '! 2 H2 + O2 -> 2 H2O',
                        'm[H2O] = 50.0 g\nn[H2O] = m[H2O] / M[H2O]'
                    ]
                }
            ],
            advancedHtml:
                '<h4>Clickable Stoichiometric Coefficients &amp; Conventions</h4>' +
                '<ul>' +
                    '<li>In the Calculator output, every species in a <code>!</code> reaction equation is <strong>clickable</strong>: clicking a species pastes its stoichiometric coefficient definition (e.g. <code>ν[H2] = 2</code>) into the input box.</li>' +
                    '<li>Set <code>__negreact__ = 1</code> if you follow the IUPAC convention where reactant stoichiometric numbers are negative (<code>ν[H2] = -2</code>).</li>' +
                    '<li>Use <code>&lt;=&gt;</code> for equilibrium arrows (e.g. <code>! N2 + 3 H2 &lt;=&gt; 2 NH3</code>). You can also append a second <code>!</code> on the same line to add a side note.</li>' +
                    '<li>Plain text comments automatically detect and typeset chemical formulas (like <code>H2SO4</code> or <code>CaCl2</code>), and clicking them pastes <code>[Formula]</code> into your input.</li>' +
                '</ul>',
            advancedExamples: [
                {
                    caption: 'Equilibrium reaction with side comment and parenthesized formula molar mass',
                    rows: [
                        '! N2 + 3 H2 <=> 2 NH3 ! Haber process',
                        'm_salt = 2.50 g\nn_salt = m_salt / M[Fe2(SO4)3]'
                    ]
                }
            ]
        },
        {
            id: 'sec-annotations',
            number: 6,
            title: 'Annotations & Documenting Work',
            shortTitle: 'Annotations & Notes',
            basicHtml:
                '<p>To turn a calculation into a readable lab notebook or worked solution, you can interleave annotations right alongside your math:</p>' +
                '<ul>' +
                    '<li><strong>Plain text lines:</strong> Any line that is not a calculation or command is formatted as a comment, with automatic chemical formula rendering and clickable <code>http://</code> or <code>https://</code> links.</li>' +
                    '<li><strong><code>#</code> verbatim comments:</strong> Lines starting with <code>#</code> are printed verbatim without automatic formula parsing.</li>' +
                    '<li><strong><code>!</code> chemical equations:</strong> Centered reaction equations rendered with <code>mhchem</code>.</li>' +
                '</ul>',
            basicExamples: [
                {
                    caption: 'Comments, auto-formatted formulas, and reaction equations',
                    rows: [
                        '# Step 1: Neutralization of HCl with NaOH',
                        'Dissolve NaOH in H2O to prepare the titrant.',
                        '! HCl + NaOH -> NaCl + H2O'
                    ]
                }
            ],
            advancedHtml:
                '<h4>Displayed Algebra Equations (<code>@</code>)</h4>' +
                '<p>Start a line with <code>@</code> to display a centered symbolic algebra equation (rendered via KaTeX) without evaluating it numerically. You can add a trailing note after a second <code>@</code>. Clicking the displayed equation pastes it back into the input box.</p>' +
                '<p>Similarly, an equation with two <code>=</code> signs (e.g. <code>PV = nRT = constant</code>) is automatically rendered as displayed algebra.</p>',
            advancedExamples: [
                {
                    caption: 'Displayed algebra with side annotation',
                    rows: [
                        '@ P V = n R T @ Ideal gas law',
                        '@ \\Delta G^\\circ = -R T \\ln K @ Standard free energy'
                    ]
                }
            ]
        },
        {
            id: 'sec-errors',
            number: 7,
            title: 'Errors, Warnings & Troubleshooting',
            shortTitle: 'Errors & Warnings',
            basicHtml:
                '<p>Physical quantities obey stricter rules than pure numbers: you cannot add a velocity to a time, and you cannot take <code>log()</code> of a quantity that still has units. When an operation fails, PQsheet prints a red error message and highlights the exact sub-expression (<code>problem = ...</code>) that caused it.</p>' +
                '<p>If a calculation produces a non-integer unit exponent (such as \\(\\mathrm{s}^{1/2}\\)), PQsheet still computes the result and displays a warning so you can check whether you forgot a factor.</p>' +
                '<p><strong>Fixing mistakes:</strong> Press <code>Ctrl+Z</code> (outside the text box) or the browser <strong>Back</strong> button to undo the last step and reload its commands into the input box for editing. You can also click <strong>export → resubmit</strong> to edit and replay the entire session.</p>',
            basicExamples: [
                {
                    caption: 'Dimensional mismatch errors and fractional-exponent warnings',
                    rows: [
                        't_a = 0.05 s\nt_b = 52.100 s\ndist = 4.52 m',
                        'v = dist / t_a + t_b',
                        'log_fails = log(dist)',
                        'sqrt_warn = sqrt(t_a)'
                    ]
                }
            ],
            advancedHtml:
                '<h4>Common Diagnostic Messages</h4>' +
                '<ul>' +
                    '<li><strong><code>The quantity \'...\' is not defined yet</code>:</strong> Check spelling, capitalization, or subscripts (<code>t1</code> vs. <code>t_1</code>).</li>' +
                    '<li><strong><code>PQCalc does not recognize the unit \'...\'</code>:</strong> The <code>using</code> command requires built-in units; define a custom unit as a quantity and use <code>in</code> instead.</li>' +
                    '<li><strong>Spreadsheet validation errors:</strong> If clicking <strong>spreadsheet</strong> shows an alert, check that every line has an explicit name (<code>x = ...</code>) and no quantity name is defined twice.</li>' +
                '</ul>',
            advancedExamples: []
        },
        {
            id: 'sec-spreadsheet',
            number: 8,
            title: 'Working with the Spreadsheet (PQsheet)',
            shortTitle: 'Spreadsheet (PQsheet)',
            basicHtml:
                '<p>Once you have worked out a calculation in the <strong>Calculator</strong> tab, click the <strong>spreadsheet</strong> button to turn it into a live, unit-aware multi-row table:</p>' +
                '<ul>' +
                    '<li><strong>Value columns</strong> (white cells) hold your input measurements. Type numbers with any compatible units and significant figures (e.g. <code>19.2 mL</code> in Row 1 and <code>0.0500 L</code> in Row 2).</li>' +
                    '<li><strong>Formula columns</strong> (tinted blue headers) evaluate automatically as soon as all dependent values in that row are entered.</li>' +
                    '<li><strong>Navigation:</strong> Row 1 is prefilled from your Calculator example, with a blank Row 2 ready for new data. Press <strong>Tab</strong> to move across editable cells, and press <strong>Enter</strong> in the last row to append a new row.</li>' +
                '</ul>' +
                '<div class="manual-mini-sheet">' +
                    '<div class="manual-mini-sheet-title">Example Spreadsheet generated from the dilution calculation below</div>' +
                    '<table class="manual-static-table">' +
                        '<thead><tr><th>c2</th><th>V1</th><th>V2</th><th class="formula-col">c1 = c2 * (V2 / V1)</th></tr></thead>' +
                        '<tbody>' +
                            '<tr><td><code>3.24 mM</code></td><td><code>19.2 mL</code></td><td><code>132. mL</code></td><td class="formula-val">22.3 mM</td></tr>' +
                            '<tr><td><code>1.00 mM</code></td><td><code>50.0 mL</code></td><td><code>0.250 L</code></td><td class="formula-val">5.00 mM</td></tr>' +
                        '</tbody>' +
                    '</table>' +
                '</div>',
            basicExamples: [
                {
                    caption: 'Load this calculation, press "go", then click "spreadsheet"',
                    buttonLabel: 'Try in Calculator',
                    rows: [
                        'c1 = ?\nc2 = 3.24 mM\nV1 = 19.2 mL\nV2 = 132. mL\nc1 = c2 * (V2 / V1)'
                    ]
                }
            ],
            advancedHtml:
                '<h4>Spreadsheet Sanity Checks &amp; Rules</h4>' +
                '<ul>' +
                    '<li><strong>All quantities must be named:</strong> Unnamed expressions cannot become spreadsheet columns.</li>' +
                    '<li><strong>No reused names:</strong> Each quantity name may only be defined once in the calculation (unknown declarations like <code>c1 = ?</code> are ignored and do not count as a duplicate).</li>' +
                    '<li><strong>Preferred units (<code>using</code>):</strong> Any <code>using</code> statement in your calculation sets the display unit for that column across all rows. Display-only <code>in</code> lines and comments are skipped.</li>' +
                    '<li><strong>Incompatible units:</strong> If you enter an incompatible unit in a row (e.g. <code>10 g</code> in a volume column), that cell and dependent formula cells highlight in red without crashing the rest of the table.</li>' +
                    '<li><strong>Switching tabs:</strong> Switch freely between <strong>Calculator</strong>, <strong>Spreadsheet</strong>, and <strong>Manual</strong>—your spreadsheet rows persist automatically in <code>localStorage</code>.</li>' +
                '</ul>',
            advancedExamples: [
                {
                    caption: 'Spreadsheet-ready stoichiometry with preferred output unit (mmol)',
                    rows: [
                        'c_sol = 0.500 mol/L\nV_sol = 25.0 mL\nn_sol = c_sol * V_sol\nn_sol using mmol'
                    ]
                }
            ]
        },
        {
            id: 'sec-sigfigs',
            number: 9,
            title: 'Significant Figures & Uncertainty Propagation',
            shortTitle: 'Sig Figs & Uncertainty',
            basicHtml:
                '<p>Internally, PQsheet assigns every quantity an uncertainty. A measured value like <code>m = 2.4 g</code> receives an uncertainty of \\(\\pm 0.1\\ \\mathrm{g}\\) (one unit in the last digit shown). Integers without a decimal point (e.g. <code>n = 2 mol</code>) have zero uncertainty (exact).</p>' +
                '<p>During multi-step calculations, intermediate steps display an extra <em>guard digit</em> so you can check arithmetic without rounding drift, while the final answer is rounded to the proper number of significant figures. To enter an explicit uncertainty, write it in parentheses: <code>10.5(2) m</code>.</p>',
            basicExamples: [
                {
                    caption: 'Propagating explicit uncertainties',
                    rows: [
                        'x = 10.5(2) m\nt = 2.0(1) s\nv = x / t'
                    ]
                }
            ],
            advancedHtml:
                '<h4>Gaussian Error Propagation Model</h4>' +
                '<p>For two quantities \\(q_1 = v_1 \\pm d_1\\) and \\(q_2 = v_2 \\pm d_2\\), PQsheet estimates the uncertainty \\(d_3\\) of \\(q_3\\) as:</p>' +
                '<ul>' +
                    '<li><strong>Addition / Subtraction:</strong> \\(d_3 = \\sqrt{d_1^2 + d_2^2}\\)</li>' +
                    '<li><strong>Multiplication / Division:</strong> \\(d_3 = |v_3| \\sqrt{\\left(\\dfrac{d_1}{v_1}\\right)^2 + \\left(\\dfrac{d_2}{v_2}\\right)^2}\\)</li>' +
                    '<li><strong>Power \\(q_1^{q_2}\\):</strong> \\(d_3 = |v_3|\\left(\\left|\\dfrac{d_1}{v_1} v_2\\right| + d_2 \\ln|v_1|\\right)\\)</li>' +
                    '<li><strong>Unary functions:</strong> \\(\\exp(q_1)\\): \\(d_2 = d_1 |v_2|\\); &nbsp; \\(\\ln(q_1)\\) and \\(\\log(q_1)\\): \\(d_2 = \\dfrac{d_1}{|v_1|}\\)</li>' +
                '</ul>' +
                '<p>Turn on <code>__showuncert__ = 1</code> to display uncertainties explicitly in parentheses, or use <code>moredigits(q)</code> and <code>uncertainty(q)</code> to inspect internal values.</p>',
            advancedExamples: [
                {
                    caption: 'Inspecting propagated uncertainty with __showuncert__, moredigits(), and uncertainty()',
                    rows: [
                        '__showuncert__ = 1\nx = 10.5(2) m\nt = 2.0(1) s\nv = x / t',
                        'v_more = moredigits(v)\nv_err = uncertainty(v)'
                    ]
                }
            ]
        },
        {
            id: 'sec-ui-export',
            number: 10,
            title: 'User Interface, Exporting & Sharing',
            shortTitle: 'UI, Export & Sharing',
            basicHtml:
                '<h4>Calculator Controls</h4>' +
                '<ul>' +
                    '<li><strong><code>go</code> / <code>Enter</code>:</strong> Runs the commands in the text box. Use <strong><code>Shift+Enter</code></strong> to insert a new line for multi-line input.</li>' +
                    '<li><strong>Click-to-paste results:</strong> Click any rendered quantity or unknown in the output area above the input box to paste its name directly at the cursor—a quick way to reuse long names without typos.</li>' +
                    '<li><strong>Dropdown menus:</strong> Insert <code>units</code>, <code>functions</code>, special <code>symbols</code> (<code>°</code>, <code>μ</code>, <code>Δ</code>, <code>ν</code>, <code>ρ</code>, etc.), or physical <code>constants</code> at the cursor.</li>' +
                    '<li><strong><code>export</code>:</strong> Opens the Calculation Export dialog with your plain-text input log, a <code>resubmit</code> button to edit and replay the session, all known quantities, a printable logbook, and <strong>Print / PDF</strong>.</li>' +
                    '<li><strong><code>reset</code>:</strong> Clears the current calculation and spreadsheet (after confirmation).</li>' +
                '</ul>' +
                '<h4>Spreadsheet Export (IUPAC Quotient Format)</h4>' +
                '<p>Click <strong>Export</strong> inside the Spreadsheet tab to generate publication-ready tables in <strong>Markdown (<code>.md</code>)</strong>, standalone <strong>HTML (<code>.html</code>)</strong>, or <strong>Print / PDF</strong>:</p>' +
                '<ul>' +
                    '<li><strong>Row 1:</strong> Quantity names and units in IUPAC quotient style taken from Row 1 (e.g. <code>c2 / mM</code>, <code>V1 / mL</code>).</li>' +
                    '<li><strong>Row 2:</strong> Column formulas (plain text in <code>.md</code>; typeset math in <code>.html</code> and PDF).</li>' +
                    '<li><strong>Row 3+:</strong> Every measurement converted into its column\'s Row-1 unit and printed as a plain number with proper significant figures.</li>' +
                '</ul>',
            basicExamples: [],
            advancedHtml:
                '<h4>LibreTexts Export, Session Saving &amp; Shareable Links</h4>' +
                '<ul>' +
                    '<li><strong>Formatted for LibreTexts:</strong> The Calculator Export dialog includes a ready-to-paste LibreTexts math/chemistry version with a one-click <strong>Copy LibreTexts</strong> button.</li>' +
                    '<li><strong>Shareable URLs:</strong> The Export dialog builds a <code>?prefill=...</code> link encoding your entire calculation. Opening that link automatically loads and runs the calculation.</li>' +
                    '<li><strong>Re-importing Markdown formulas:</strong> Because Row 2 of the <code>.md</code> Spreadsheet export uses plain PQsheet syntax, you can copy formulas back into the Calculator.</li>' +
                    '<li><strong>Automatic saving:</strong> Both your Calculator log and Spreadsheet rows are stored automatically in your browser\'s <code>localStorage</code>.</li>' +
                '</ul>',
            advancedExamples: []
        },
        {
            id: 'sec-teaching',
            number: 11,
            title: 'Teaching Features & Switches',
            shortTitle: 'Teaching & Switches',
            basicHtml:
                '<p>PQsheet provides special <strong>switches</strong> (written with double underscores) that adapt the output for teaching, worksheets, or advanced labs. Turn a switch on with <code>= 1</code> and off with <code>= 0</code>:</p>' +
                '<ul>' +
                    '<li><code>__newby__ = 1</code> — echoes each raw typed line in maroon above the typeset output, helping beginners compare plain-text parentheses with rendered math.</li>' +
                    '<li><code>__hideunits__ = 1</code> — hides units in intermediate and final steps (useful for unit-analysis practice worksheets).</li>' +
                    '<li><code>__hidenumbers__ = 1</code> — hides numerical values in the final answer while keeping units visible (useful for arithmetic practice worksheets).</li>' +
                '</ul>',
            basicExamples: [
                {
                    caption: 'Echoing input (__newby__) and hiding units/numbers for worksheets',
                    rows: [
                        '__newby__ = 1\nt_Trip = 4.30 h\nd_Trip = 231. km',
                        '__newby__ = 0\n__hideunits__ = 1\nv_Trip = d_Trip / t_Trip',
                        '__hideunits__ = 0\n__hidenumbers__ = 1\nv_Trip2 = d_Trip / t_Trip'
                    ]
                }
            ],
            advancedHtml:
                '<h4>Complete Switch Reference</h4>' +
                '<table class="manual-static-table">' +
                    '<thead><tr><th>Switch</th><th>Effect when set to <code>1</code></th></tr></thead>' +
                    '<tbody>' +
                        '<tr><td><code>__newby__</code></td><td>Mirrors raw input lines above rendered output; disables unnamed expressions.</td></tr>' +
                        '<tr><td><code>__showuncert__</code></td><td>Displays propagated uncertainties explicitly in parentheses, e.g. <code>4.531(5)</code>.</td></tr>' +
                        '<tr><td><code>__hideunits__</code></td><td>Blanks out units in calculation output (for worksheets).</td></tr>' +
                        '<tr><td><code>__hidenumbers__</code></td><td>Blanks out numbers in calculation output (for worksheets).</td></tr>' +
                        '<tr><td><code>__allowupdate__</code></td><td>Suppresses the green warning when redefining an existing quantity name.</td></tr>' +
                        '<tr><td><code>__names__</code></td><td>Requires explicit <code>name =</code> assignments (unnamed lines become comments).</td></tr>' +
                        '<tr><td><code>__negreact__</code></td><td>Uses negative stoichiometric numbers for reactants when clicking <code>!</code> equations.</td></tr>' +
                        '<tr><td><code>__scrunch__</code></td><td>Reduces vertical line spacing (<code>60%</code>) for compact printing.</td></tr>' +
                        '<tr><td><code>__latex__</code></td><td>Outputs raw LaTeX delimiters without clickable HTML wrapper spans.</td></tr>' +
                    '</tbody>' +
                '</table>' +
                '<p style="margin-top: 8px;"><strong>Pre-configuring switches via URL:</strong> Append <code>?switch=newby*showuncert</code> (asterisk-separated switch names without underscores) to a PQsheet URL to activate switches automatically for a class.</p>',
            advancedExamples: []
        },
        {
            id: 'sec-offline',
            number: 12,
            title: 'Limitations, Offline Use & Hosting',
            shortTitle: 'Offline Use & Limits',
            basicHtml:
                '<h4>100% Offline Use</h4>' +
                '<p>PQsheet requires no installation, no server, and no internet connection. Simply open <code>pqsheet.html</code> (the self-contained single-file bundle with embedded KaTeX and fonts) directly in Chrome, Edge, Firefox, or Safari.</p>' +
                '<h4>Numerical &amp; Mathematical Scope</h4>' +
                '<ul>' +
                    '<li><strong>Real scalars only:</strong> PQsheet works with real scalar physical quantities. It does not support complex numbers, vectors, matrices, or tensors.</li>' +
                    '<li><strong>Floating-point precision:</strong> Numbers use standard IEEE-754 double precision (up to ~16 significant digits, magnitudes up to roughly \\(1.8 \\times 10^{308}\\)).</li>' +
                    '<li><strong>Multi-row datasets:</strong> While PQsheet\'s Spreadsheet tab handles multi-trial tables and unit-normalized exports, advanced statistical modeling or curve fitting is best done in dedicated tools such as R, Python, or MATLAB.</li>' +
                '</ul>',
            basicExamples: [],
            advancedHtml:
                '<h4>Static Hosting &amp; Rebuilding the Single-File Bundle</h4>' +
                '<ul>' +
                    '<li><strong>Static deployment:</strong> Because PQsheet is pure HTML, CSS, and JavaScript, you can host the repository directly on GitHub Pages, Netlify, Cloudflare Pages, or any local web server (e.g. <code>python -m http.server 8080</code>).</li>' +
                    '<li><strong>Rebuilding <code>pqsheet.html</code>:</strong> After editing <code>index.html</code>, <code>css/style.css</code>, or any script in <code>js/</code>, run <code>python build_standalone.py</code> to regenerate the single-file offline bundle with all scripts, styles, icons, and WOFF2 fonts embedded.</li>' +
                '</ul>',
            advancedExamples: []
        }
    ];

    function buildManualMarkup() {
        var tocItems = [];
        var sectionBlocks = [];

        for (var i = 0; i < SECTIONS.length; i++) {
            var sec = SECTIONS[i];
            tocItems.push(
                '<li><a href="#' + sec.id + '" class="manual-toc-link" data-target="' + sec.id + '">' +
                    '<span class="manual-toc-num">' + sec.number + '.</span> ' + escapeHtml(sec.shortTitle) +
                '</a></li>'
            );

            var basicExHtml = '';
            for (var b = 0; b < sec.basicExamples.length; b++) {
                basicExHtml += renderExampleTableHtml(sec.basicExamples[b]);
            }

            var hasAdvanced = !!(sec.advancedHtml || (sec.advancedExamples && sec.advancedExamples.length > 0));
            var advancedBlockHtml = '';
            if (hasAdvanced) {
                var advExHtml = '';
                if (sec.advancedExamples) {
                    for (var a = 0; a < sec.advancedExamples.length; a++) {
                        advExHtml += renderExampleTableHtml(sec.advancedExamples[a]);
                    }
                }
                advancedBlockHtml =
                    '<div class="manual-adv-wrapper">' +
                        '<button type="button" class="manual-adv-toggle" aria-expanded="false">' +
                            '<span class="manual-adv-arrow">&#9656;</span> Show Advanced' +
                        '</button>' +
                        '<div class="manual-adv-content" hidden>' +
                            sec.advancedHtml +
                            advExHtml +
                        '</div>' +
                    '</div>';
            }

            sectionBlocks.push(
                '<section id="' + sec.id + '" class="manual-section">' +
                    '<h2 class="manual-section-heading">' +
                        '<span class="manual-section-num">' + sec.number + '.</span> ' + escapeHtml(sec.title) +
                    '</h2>' +
                    '<div class="manual-basic-content">' +
                        sec.basicHtml +
                        basicExHtml +
                    '</div>' +
                    advancedBlockHtml +
                '</section>'
            );
        }

        return (
            '<div class="manual-layout">' +
                '<nav class="manual-toc" aria-label="Manual Table of Contents">' +
                    '<div class="manual-toc-title">Table of Contents</div>' +
                    '<ol class="manual-toc-list">' + tocItems.join('') + '</ol>' +
                '</nav>' +
                '<main class="manual-main">' +
                    '<header class="manual-hero">' +
                        '<h1>PQsheet User Manual</h1>' +
                        '<p>Reference guide for the <strong>PQcalc</strong> physical-quantity calculator and <strong>PQsheet</strong> unit-aware spreadsheet. Basic topics are shown by default; click <strong>Show Advanced</strong> in any section for deeper details, or click <strong>Try in Calculator</strong> to load any example directly into your workspace.</p>' +
                    '</header>' +
                    sectionBlocks.join('') +
                '</main>' +
            '</div>'
        );
    }

    function createController(options) {
        var viewEl = options.viewEl;
        var containerEl = options.containerEl;
        var renderMath = options.renderMath || function () {};
        var onTryExample = options.onTryExample || function () {};
        var onOpenCalculator = options.onOpenCalculator || function () {};
        var onOpenSpreadsheet = options.onOpenSpreadsheet || function () {};
        var tabCalcBtn = options.tabCalcBtn;
        var tabSheetBtn = options.tabSheetBtn;
        var toggleAllBtn = options.toggleAllBtn;
        var printBtn = options.printBtn;

        var isBuilt = false;
        var allExpanded = false;

        function setSectionAdvanced(toggleBtn, expand) {
            var content = toggleBtn.nextElementSibling;
            if (!content) return;
            toggleBtn.setAttribute('aria-expanded', expand ? 'true' : 'false');
            if (expand) {
                content.removeAttribute('hidden');
                toggleBtn.innerHTML = '<span class="manual-adv-arrow">&#9662;</span> Hide Advanced';
                toggleBtn.classList.add('expanded');
                if (!content._mathRendered) {
                    renderMath(content);
                    content._mathRendered = true;
                }
            } else {
                content.setAttribute('hidden', '');
                toggleBtn.innerHTML = '<span class="manual-adv-arrow">&#9656;</span> Show Advanced';
                toggleBtn.classList.remove('expanded');
            }
        }

        function updateToggleAllLabel() {
            if (!toggleAllBtn) return;
            toggleAllBtn.textContent = allExpanded ? 'Hide All Advanced' : 'Show All Advanced';
        }

        function ensureBuilt() {
            if (isBuilt || !containerEl) return;
            containerEl.innerHTML = buildManualMarkup();
            renderMath(containerEl);

            // Wire per-section Show/Hide Advanced toggles
            containerEl.querySelectorAll('.manual-adv-toggle').forEach(function (btn) {
                btn.addEventListener('click', function () {
                    var isOpen = btn.getAttribute('aria-expanded') === 'true';
                    setSectionAdvanced(btn, !isOpen);
                });
            });

            // Wire Try in Calculator buttons
            containerEl.querySelectorAll('.manual-try-btn').forEach(function (btn) {
                btn.addEventListener('click', function () {
                    var code = btn.getAttribute('data-code');
                    if (code) {
                        close();
                        onTryExample(code);
                    }
                });
            });

            // Wire TOC smooth scrolling inside the manual scroll container
            containerEl.querySelectorAll('.manual-toc-link').forEach(function (link) {
                link.addEventListener('click', function (e) {
                    e.preventDefault();
                    var targetId = link.getAttribute('data-target');
                    var targetEl = targetId ? document.getElementById(targetId) : null;
                    if (targetEl) {
                        targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }
                });
            });

            isBuilt = true;
        }

        if (tabCalcBtn) {
            tabCalcBtn.addEventListener('click', function () {
                close();
                onOpenCalculator();
            });
        }

        if (tabSheetBtn) {
            tabSheetBtn.addEventListener('click', function () {
                if (tabSheetBtn.disabled) return;
                close();
                onOpenSpreadsheet();
            });
        }

        if (toggleAllBtn) {
            toggleAllBtn.addEventListener('click', function () {
                ensureBuilt();
                allExpanded = !allExpanded;
                containerEl.querySelectorAll('.manual-adv-toggle').forEach(function (btn) {
                    setSectionAdvanced(btn, allExpanded);
                });
                updateToggleAllLabel();
            });
        }

        if (printBtn) {
            printBtn.addEventListener('click', function () {
                ensureBuilt();
                document.body.classList.add('printing-manual');
                var cleanup = function () {
                    document.body.classList.remove('printing-manual');
                    window.removeEventListener('afterprint', cleanup);
                };
                window.addEventListener('afterprint', cleanup);
                window.print();
                setTimeout(cleanup, 1000);
            });
        }

        function open() {
            ensureBuilt();
            if (viewEl) {
                viewEl.removeAttribute('hidden');
            }
            document.body.classList.add('manual-open');
        }

        function close() {
            if (viewEl) {
                viewEl.setAttribute('hidden', '');
            }
            document.body.classList.remove('manual-open');
        }

        function isOpen() {
            return !!(viewEl && !viewEl.hasAttribute('hidden'));
        }

        function setSpreadsheetEnabled(enabled) {
            if (tabSheetBtn) {
                tabSheetBtn.disabled = !enabled;
                tabSheetBtn.title = enabled
                    ? 'Open Spreadsheet tab'
                    : 'Run a calculation first to create a spreadsheet';
            }
        }

        return {
            open: open,
            close: close,
            isOpen: isOpen,
            setSpreadsheetEnabled: setSpreadsheetEnabled
        };
    }

    return {
        SECTIONS: SECTIONS,
        createController: createController
    };
}));
