// morespace/js/spreadsheet.js - Light-weight spreadsheet engine and UI for PQcalc
(function (root, factory) {
    if (typeof exports === 'object' && typeof module !== 'undefined') {
        var Quantities = require('./quantities');
        var MathParser = require('./parser');
        var Calculator = require('./calculator');
        module.exports = factory(Quantities, MathParser, Calculator, typeof global !== 'undefined' ? global : root);
    } else {
        root.Spreadsheet = factory(root.Quantities, root.MathParser, root.Calculator, root);
    }
}(typeof self !== 'undefined' ? self : this, function (Quantities, MathParser, Calculator, root) {
    'use strict';

    var Q = Quantities.Q;
    var unitquant = Quantities.unitquant;
    var unit_string = Quantities.unit_string;
    var ascii_units = Quantities.ascii_units;
    var latex_units = Quantities.latex_units;
    var ascii_number = Quantities.ascii_number;
    var latex_number = Quantities.latex_number;
    var sigfig = Quantities.sigfig;
    var ascii_qvalue = Quantities.ascii_qvalue;
    var latex_name = Quantities.latex_name;
    var latex_writer = Quantities.latex_writer;
    var latex_subs = Calculator.latex_subs;
    var interpret = MathParser.interpret;
    var scan = MathParser.scan;
    var check_name = MathParser.check_name;
    var extract_identifier = MathParser.extract_identifier;
    var classify_input = Calculator.classify_input;
    var InputTypes = Calculator.InputTypes;

    function toNum(v) {
        if (v && typeof v === 'object' && ('numerator' in v) && ('denominator' in v)) {
            return v.numerator / v.denominator;
        }
        return Number(v);
    }

    function parsePrefUnits(unitsStr) {
        var trimmed = (unitsStr || '').trim();
        if (!trimmed) return [];
        if (trimmed === '°ΔC' || trimmed === '°aC') {
            return [trimmed];
        }
        return trimmed.split(/\s+/);
    }

    function hasExplicitAssignment(line) {
        var trimmed = line.trim();
        var m = extract_identifier(trimmed);
        if (!m) return false;
        var rest = trimmed.slice(m.length).trim();
        return rest.startsWith('=');
    }

    function findReferencedVariables(expr, definedSet) {
        var tokens = scan(expr);
        var deps = [];
        var seen = new Set();
        for (var i = 0; i < tokens.length; i++) {
            if (tokens[i][0] === 'I') {
                var ident = tokens[i][1];
                if (definedSet.has(ident) && !seen.has(ident)) {
                    seen.add(ident);
                    deps.push(ident);
                }
            }
        }
        return deps;
    }

    /**
     * Parse past PQcalc input text and build a spreadsheet schema.
     * Enforces sanity checks:
     *  - No unnamed values/expressions
     *  - No reuse of quantity names (except `name = ?`, which is ignored)
     *  - At least one named quantity
     *
     * Returns { ok: true, columns: [...], initialRow: { name: rawText, ... } }
     *      or { ok: false, error: "..." }
     */
    function buildSchemaFromInput(inputText) {
        var state = new Calculator.State();
        var lines = (inputText || '').replace(/\r/g, '').split('\n');
        var columns = [];
        var colByName = {};
        var definedSet = new Set();
        var initialRow = {};

        for (var i = 0; i < lines.length; i++) {
            var line = lines[i];
            if (!line || !line.trim()) continue;

            var classification;
            try {
                classification = classify_input(line, state);
            } catch (e) {
                continue;
            }

            var inputType = classification[0];
            var name = classification[1];
            var expression = classification[2];

            if (inputType === InputTypes.Empty ||
                inputType === InputTypes.Comment ||
                inputType === InputTypes.Unknown ||
                inputType === InputTypes.ConversionIn) {
                continue;
            }

            if (inputType === InputTypes.Flags) {
                if ((expression || '').trim() !== '0') {
                    state.flags.add(name);
                } else {
                    state.flags.delete(name);
                }
                continue;
            }

            if (inputType === InputTypes.ConversionUsing) {
                var targetName = (name || '').trim();
                var targetCol = colByName[targetName];
                if (targetCol) {
                    var prefu = parsePrefUnits(expression);
                    targetCol.prefUnits = prefu;
                    if (state.has(targetName)) {
                        state.get(targetName).prefu = new Set(prefu);
                    }
                }
                continue;
            }

            if (inputType === InputTypes.Calculation || inputType === InputTypes.CalcUsing) {
                // Sanity check 1: no unnamed values or expressions
                if (!hasExplicitAssignment(line)) {
                    return {
                        ok: false,
                        error: 'Cannot create spreadsheet: unnamed value or expression found ("' + line.trim() + '"). All quantities must be named.'
                    };
                }

                var checkedName;
                try {
                    checkedName = check_name(name, state);
                } catch (e) {
                    return {
                        ok: false,
                        error: 'Cannot create spreadsheet: invalid quantity name "' + name + '" (' + e.message + ').'
                    };
                }

                // Sanity check 2: no reuse of names
                if (definedSet.has(checkedName)) {
                    return {
                        ok: false,
                        error: 'Cannot create spreadsheet: quantity "' + checkedName + '" is defined more than once.'
                    };
                }

                var exprPart = expression;
                var colPrefUnits = null;
                if (inputType === InputTypes.CalcUsing) {
                    var cuParts = expression.split(' using');
                    exprPart = cuParts[0];
                    colPrefUnits = parsePrefUnits(cuParts.slice(1).join(' using'));
                }

                var exprTrimmed = (exprPart || '').trim();
                var deps;
                try {
                    deps = findReferencedVariables(exprTrimmed, definedSet);
                } catch (e) {
                    return {
                        ok: false,
                        error: 'Cannot create spreadsheet: failed to parse expression for "' + checkedName + '" (' + e.message + ').'
                    };
                }

                // Replay into state so subsequent lines classify and interpret accurately
                try {
                    var qVal = interpret(exprTrimmed, state);
                    var qCopy = qVal.copy();
                    qCopy.provenance = null;
                    qCopy.name = checkedName;
                    if (colPrefUnits && colPrefUnits.length > 0) {
                        qCopy.prefu = new Set(colPrefUnits);
                    }
                    state.set(checkedName, qCopy);
                } catch (e) {
                    return {
                        ok: false,
                        error: 'Cannot create spreadsheet: error evaluating "' + checkedName + '" (' + e.message + ').'
                    };
                }

                var kind = deps.length > 0 ? 'formula' : 'value';
                var col = {
                    name: checkedName,
                    kind: kind,
                    expr: exprTrimmed,
                    deps: deps,
                    prefUnits: colPrefUnits
                };

                columns.push(col);
                colByName[checkedName] = col;
                definedSet.add(checkedName);

                if (kind === 'value') {
                    initialRow[checkedName] = exprTrimmed;
                }
            }
        }

        if (columns.length === 0) {
            return {
                ok: false,
                error: 'Cannot create spreadsheet: no named quantities found in past calculations.'
            };
        }

        return {
            ok: true,
            columns: columns,
            initialRow: initialRow
        };
    }

    function applyPreferredUnits(q, prefUnits) {
        if (!prefUnits || prefUnits.length === 0) return q;
        if (prefUnits.length === 1 && prefUnits[0] === '°aC') {
            var qTemp = q.add(new Q(0.0));
            if (!unitquant['K'].units.equals(qTemp.units)) {
                throw new Error('Only quantities in kelvin may be converted to celsius');
            }
        } else {
            for (var i = 0; i < prefUnits.length; i++) {
                if (prefUnits[i] !== '°ΔC' && prefUnits[i] !== '°aC' && !(prefUnits[i] in unitquant)) {
                    throw new Error("Unrecognized unit '" + prefUnits[i] + "'");
                }
            }
        }
        var copy = q.copy();
        copy.prefu = new Set(prefUnits);
        return copy;
    }

    /**
     * Evaluate one row of spreadsheet inputs against the schema.
     * Returns { values: { colName: displayText }, errors: { colName: errMsg } }
     */
    function evaluateRow(schema, rowData) {
        var rowState = new Calculator.State();
        var values = {};
        var errors = {};
        var quantities = {};
        var rawFormulas = {};

        for (var i = 0; i < schema.columns.length; i++) {
            var col = schema.columns[i];
            if (col.kind === 'value') {
                var raw = (rowData && typeof rowData[col.name] === 'string') ? rowData[col.name].trim() : '';
                if (!raw) {
                    values[col.name] = '';
                    continue;
                }
                try {
                    var qIn = interpret(raw, rowState);
                    qIn = applyPreferredUnits(qIn, col.prefUnits);
                    var qStored = qIn.copy();
                    qStored.provenance = null;
                    qStored.name = col.name;
                    rowState.set(col.name, qStored);
                    quantities[col.name] = qStored;
                    values[col.name] = raw;
                } catch (e) {
                    values[col.name] = raw;
                    errors[col.name] = e.message || 'Invalid value';
                }
            } else {
                // Formula column: populate only once all dependent values are available
                var allAvailable = true;
                for (var d = 0; d < col.deps.length; d++) {
                    if (!rowState.has(col.deps[d])) {
                        allAvailable = false;
                        break;
                    }
                }
                if (!allAvailable) {
                    values[col.name] = '';
                    continue;
                }
                try {
                    var qOutRaw = interpret(col.expr, rowState);
                    var qOut = applyPreferredUnits(qOutRaw, col.prefUnits);
                    var qOutStored = qOut.copy();
                    qOutStored.provenance = null;
                    qOutStored.name = col.name;
                    rowState.set(col.name, qOutStored);
                    quantities[col.name] = qOutStored;
                    rawFormulas[col.name] = qOutRaw;
                    values[col.name] = ascii_qvalue(qOut);
                } catch (e) {
                    values[col.name] = '';
                    errors[col.name] = e.message || 'Calculation error';
                }
            }
        }

        return { values: values, errors: errors, quantities: quantities, rawFormulas: rawFormulas };
    }

    function extractUnitSpec(q) {
        if (!q) {
            return {
                dimensionless: true,
                unitAscii: '',
                unitLatex: '',
                needsParensAscii: false,
                needsParensLatex: false,
                isCelsiusAbs: false,
                refUnits: null,
                unitQ: null
            };
        }
        var us = unit_string(q.number, q.units, q.prefu);
        var dimensionless = (us.poslist.length === 0 && us.neglist.length === 0);
        if (dimensionless) {
            return {
                dimensionless: true,
                unitAscii: '',
                unitLatex: '',
                needsParensAscii: false,
                needsParensLatex: false,
                isCelsiusAbs: false,
                refUnits: q.units.copy(),
                unitQ: null
            };
        }

        var negtext = '';
        if (us.neglist.length === 1 && us.neglist[0][1] === 1) {
            negtext = '/' + us.neglist[0][0];
        } else if (us.neglist.length > 0) {
            negtext = '/(' + ascii_units(us.neglist) + ')';
        }
        var unitAscii = us.poslist.length === 0
            ? ('1' + negtext)
            : (ascii_units(us.poslist) + negtext);

        var unitLatex;
        if (us.neglist.length > 0) {
            var posLatex = us.poslist.length === 0 ? '1' : latex_units(us.poslist);
            unitLatex = '\\frac{' + posLatex + '}{' + latex_units(us.neglist) + '}';
        } else {
            unitLatex = latex_units(us.poslist);
        }

        var isCelsiusAbs = (us.poslist.length === 1 && us.poslist[0][0] === '°aC' && us.poslist[0][1] === 1 && us.neglist.length === 0);
        var unitQ = null;
        if (!isCelsiusAbs) {
            try {
                unitQ = interpret(unitAscii, new Calculator.State());
            } catch (e) {
                unitQ = null;
            }
        }

        return {
            dimensionless: false,
            unitAscii: unitAscii,
            unitLatex: unitLatex,
            needsParensAscii: unitAscii.indexOf('/') !== -1 || unitAscii.indexOf(' ') !== -1,
            needsParensLatex: us.neglist.length > 0 || us.poslist.length > 1,
            isCelsiusAbs: isCelsiusAbs,
            refUnits: q.units.copy(),
            unitQ: unitQ
        };
    }

    function formatQuantityInUnitSpec(q, spec) {
        if (!q) return { text: '', isError: false };
        if (spec.refUnits && !q.units.equals(spec.refUnits)) {
            return { text: 'Error', isError: true };
        }
        try {
            var val, sf;
            if (spec.dimensionless) {
                val = toNum(q.number);
                sf = sigfig(val, q.uncert);
                return { text: ascii_number(val, sf), isError: false };
            }
            if (spec.isCelsiusAbs) {
                val = toNum(q.number) - 273.15;
                sf = sigfig(val, q.uncert);
                return { text: ascii_number(val, sf), isError: false };
            }
            if (!spec.unitQ) {
                return { text: 'Error', isError: true };
            }
            var ratio = q.div(spec.unitQ);
            val = toNum(ratio.number);
            sf = sigfig(val, ratio.uncert);
            return { text: ascii_number(val, sf), isError: false };
        } catch (e) {
            return { text: 'Error', isError: true };
        }
    }

    function isBlankDataRow(schema, rowData) {
        if (!rowData) return true;
        for (var i = 0; i < schema.columns.length; i++) {
            var col = schema.columns[i];
            if (col.kind === 'value') {
                var v = rowData[col.name];
                if (typeof v === 'string' && v.trim() !== '') {
                    return false;
                }
            }
        }
        return true;
    }

    /**
     * Build structured export data:
     *  - Row 1 (headers): IUPAC style name / unit (taken from the example row)
     *  - Row 2 (formulas): plain text & calculator-rendered LaTeX (no equal sign)
     *  - Row 3+ (dataRows): plain numbers in Row-1 units with proper sig figs (or "Error")
     */
    function buildExportData(schema, rows, fallbackInitialRow) {
        var exampleRowData = (rows && rows.length > 0 && !isBlankDataRow(schema, rows[0]))
            ? rows[0]
            : (fallbackInitialRow || {});
        var exampleEval = evaluateRow(schema, exampleRowData);
        var fallbackEval = fallbackInitialRow ? evaluateRow(schema, fallbackInitialRow) : null;

        var headers = [];
        var formulas = [];
        var unitSpecs = [];

        for (var c = 0; c < schema.columns.length; c++) {
            var col = schema.columns[c];
            var refQ = exampleEval.quantities[col.name] || (fallbackEval ? fallbackEval.quantities[col.name] : null);
            var spec = extractUnitSpec(refQ);
            unitSpecs.push(spec);

            // Row 1: IUPAC style header
            var headerAscii = col.name;
            var headerLatex = latex_name(col.name);
            if (!spec.dimensionless && spec.unitAscii) {
                headerAscii = spec.needsParensAscii
                    ? (col.name + ' / (' + spec.unitAscii + ')')
                    : (col.name + ' / ' + spec.unitAscii);
                headerLatex = spec.needsParensLatex
                    ? (latex_name(col.name) + ' / \\left(' + spec.unitLatex + '\\right)')
                    : (latex_name(col.name) + ' / ' + spec.unitLatex);
            }
            headers.push({
                name: col.name,
                kind: col.kind,
                ascii: headerAscii,
                latex: headerLatex,
                unitAscii: spec.unitAscii
            });

            // Row 2: Formula (no equal sign)
            if (col.kind === 'formula') {
                var rawF = exampleEval.rawFormulas[col.name] || (fallbackEval ? fallbackEval.rawFormulas[col.name] : null);
                var fLatex = '';
                if (rawF) {
                    try {
                        fLatex = rawF.steps(-1, latex_writer, latex_subs, new Set());
                    } catch (e) {
                        fLatex = col.expr;
                    }
                } else {
                    fLatex = col.expr;
                }
                formulas.push({
                    ascii: col.expr,
                    latex: fLatex
                });
            } else {
                formulas.push({
                    ascii: '',
                    latex: ''
                });
            }
        }

        // Row 3+: Data rows (omitting completely blank rows)
        var dataRows = [];
        var srcRows = rows || [];
        for (var r = 0; r < srcRows.length; r++) {
            if (isBlankDataRow(schema, srcRows[r])) continue;
            var ev = evaluateRow(schema, srcRows[r]);
            var outRow = [];
            for (var ci = 0; ci < schema.columns.length; ci++) {
                var cName = schema.columns[ci].name;
                if (ev.errors[cName]) {
                    outRow.push({ text: 'Error', isError: true });
                } else if (!ev.quantities[cName]) {
                    outRow.push({ text: '', isError: false });
                } else {
                    outRow.push(formatQuantityInUnitSpec(ev.quantities[cName], unitSpecs[ci]));
                }
            }
            dataRows.push(outRow);
        }

        return {
            headers: headers,
            formulas: formulas,
            dataRows: dataRows
        };
    }

    function escapeMdCell(str) {
        return String(str || '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
    }

    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function formatExportMarkdown(exportData) {
        var lines = [];
        var hCells = exportData.headers.map(function (h) { return escapeMdCell(h.ascii); });
        lines.push('| ' + hCells.join(' | ') + ' |');
        lines.push('| ' + exportData.headers.map(function () { return '---'; }).join(' | ') + ' |');

        var fCells = exportData.formulas.map(function (f) { return escapeMdCell(f.ascii); });
        lines.push('| ' + fCells.join(' | ') + ' |');

        for (var r = 0; r < exportData.dataRows.length; r++) {
            var rCells = exportData.dataRows[r].map(function (cell) { return escapeMdCell(cell.text); });
            lines.push('| ' + rCells.join(' | ') + ' |');
        }
        return lines.join('\n') + '\n';
    }

    function formatExportHtmlTable(exportData, renderLatexFn) {
        var renderTex = renderLatexFn || function (tex, fallback) {
            return escapeHtml(fallback || tex);
        };

        var parts = ['<table class="sheet-export-table">'];
        parts.push('<thead>');

        // Row 1: IUPAC headers
        parts.push('<tr class="sheet-export-header-row">');
        for (var i = 0; i < exportData.headers.length; i++) {
            var h = exportData.headers[i];
            parts.push('<th>' + renderTex(h.latex, h.ascii) + '</th>');
        }
        parts.push('</tr>');

        // Row 2: Formulas (no equal sign)
        parts.push('<tr class="sheet-export-formula-row">');
        for (var j = 0; j < exportData.formulas.length; j++) {
            var f = exportData.formulas[j];
            parts.push('<th>' + (f.latex ? renderTex(f.latex, f.ascii) : '') + '</th>');
        }
        parts.push('</tr>');
        parts.push('</thead>');

        // Row 3+: Plain numeric data
        parts.push('<tbody>');
        for (var r = 0; r < exportData.dataRows.length; r++) {
            parts.push('<tr>');
            var row = exportData.dataRows[r];
            for (var c = 0; c < row.length; c++) {
                var cell = row[c];
                if (cell.isError) {
                    parts.push('<td class="sheet-export-error">Error</td>');
                } else if (!cell.text) {
                    parts.push('<td></td>');
                } else if (cell.text.indexOf('e') !== -1 || cell.text.indexOf('E') !== -1) {
                    parts.push('<td>' + renderTex(latex_number(cell.text), cell.text) + '</td>');
                } else {
                    parts.push('<td>' + escapeHtml(cell.text) + '</td>');
                }
            }
            parts.push('</tr>');
        }
        parts.push('</tbody>');
        parts.push('</table>');
        return parts.join('\n');
    }

    function formatExportStandaloneHtml(exportData) {
        var katexObj = root.katex || null;
        var renderMathML = function (tex, fallback) {
            if (katexObj && katexObj.renderToString) {
                try {
                    return katexObj.renderToString(tex, { throwOnError: false, output: 'mathml' });
                } catch (e) {
                    return escapeHtml(fallback || tex);
                }
            }
            return escapeHtml(fallback || tex);
        };

        var tableHtml = formatExportHtmlTable(exportData, renderMathML);
        return [
            '<!DOCTYPE html>',
            '<html lang="en">',
            '<head>',
            '<meta charset="utf-8">',
            '<meta name="viewport" content="width=device-width, initial-scale=1.0">',
            '<title>PQcalc Spreadsheet Export</title>',
            '<style>',
            'body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; margin: 24px; color: #111; background: #fff; }',
            'table.sheet-export-table { border-collapse: collapse; font-size: 11pt; }',
            'table.sheet-export-table th, table.sheet-export-table td { border: 1px solid #cbd5e1; padding: 6px 12px; text-align: right; white-space: nowrap; }',
            'table.sheet-export-table tr.sheet-export-header-row th { background: #f8fafc; font-weight: 600; text-align: center; border-bottom: 1px solid #94a3b8; }',
            'table.sheet-export-table tr.sheet-export-formula-row th { background: #f1f5f9; font-weight: 400; text-align: center; border-bottom: 2px solid #64748b; }',
            'table.sheet-export-table td.sheet-export-error { color: #b91c1c; background: #fef2f2; font-weight: 600; text-align: center; }',
            '@media print { body { margin: 0.5in; } }',
            '<\/style>',
            '<\/head>',
            '<body>',
            tableHtml,
            '<\/body>',
            '<\/html>'
        ].join('\n');
    }

    function createBlankRow(schema) {
        var row = {};
        for (var i = 0; i < schema.columns.length; i++) {
            if (schema.columns[i].kind === 'value') {
                row[schema.columns[i].name] = '';
            }
        }
        return row;
    }

    /**
     * DOM Controller for the full-screen Spreadsheet tab in morespace/.
     */
    function createController(options) {
        var viewEl = options.viewEl;
        var tableContainerEl = options.tableContainerEl;
        var tabCalcBtn = options.tabCalcBtn;
        var renderMath = options.renderMath || function () {};
        var onChange = options.onChange || function () {};
        var onClose = options.onClose || function () {};

        var schema = null;
        var initialRowSnapshot = null;
        var inputSignature = null;
        var rows = []; // Array of { colName: rawInputString }
        var isOpen = false;
        var tbodyEl = null;

        function getValueColumns() {
            if (!schema) return [];
            return schema.columns.filter(function (c) { return c.kind === 'value'; });
        }

        function updateRowOutputs(rowIndex, showInputErrors) {
            if (!tbodyEl || !schema || rowIndex < 0 || rowIndex >= rows.length) return;
            var tr = tbodyEl.children[rowIndex];
            if (!tr) return;

            var evalRes = evaluateRow(schema, rows[rowIndex]);
            for (var c = 0; c < schema.columns.length; c++) {
                var col = schema.columns[c];
                var td = tr.children[c];
                if (!td) continue;

                if (col.kind === 'value') {
                    var input = td.querySelector('input');
                    if (input) {
                        if (showInputErrors && evalRes.errors[col.name]) {
                            input.classList.add('sheet-cell-error');
                            input.title = evalRes.errors[col.name];
                        } else if (!evalRes.errors[col.name]) {
                            input.classList.remove('sheet-cell-error');
                            input.title = '';
                        }
                    }
                } else {
                    if (evalRes.errors[col.name]) {
                        td.textContent = 'Error';
                        td.classList.add('sheet-formula-error');
                        td.title = evalRes.errors[col.name];
                    } else {
                        td.textContent = evalRes.values[col.name] || '';
                        td.classList.remove('sheet-formula-error');
                        td.title = '= ' + col.expr + (col.prefUnits && col.prefUnits.length ? ' using ' + col.prefUnits.join(' ') : '');
                    }
                }
            }
        }

        function focusCell(rowIndex, colName) {
            if (!tbodyEl) return;
            var tr = tbodyEl.children[rowIndex];
            if (!tr) return;
            var input = tr.querySelector('input[data-col="' + CSS.escape(colName) + '"]');
            if (input) {
                input.focus();
                input.select();
            }
        }

        function appendRowElement(rowIndex) {
            var tr = document.createElement('tr');
            var valueCols = getValueColumns();

            for (var c = 0; c < schema.columns.length; c++) {
                (function (col) {
                    var td = document.createElement('td');
                    if (col.kind === 'value') {
                        td.className = 'sheet-value-cell';
                        var input = document.createElement('input');
                        input.type = 'text';
                        input.className = 'sheet-input';
                        input.setAttribute('data-col', col.name);
                        input.setAttribute('autocomplete', 'off');
                        input.setAttribute('spellcheck', 'false');
                        input.value = rows[rowIndex][col.name] || '';

                        input.addEventListener('input', function () {
                            var idx = Array.prototype.indexOf.call(tbodyEl.children, tr);
                            if (idx === -1) return;
                            rows[idx][col.name] = input.value;
                            updateRowOutputs(idx, false);
                            onChange();
                        });

                        input.addEventListener('blur', function () {
                            var idx = Array.prototype.indexOf.call(tbodyEl.children, tr);
                            if (idx === -1) return;
                            updateRowOutputs(idx, true);
                        });

                        input.addEventListener('keydown', function (e) {
                            var idx = Array.prototype.indexOf.call(tbodyEl.children, tr);
                            if (idx === -1) return;

                            if (e.key === 'Tab') {
                                e.preventDefault();
                                updateRowOutputs(idx, true);
                                var vPos = -1;
                                for (var vi = 0; vi < valueCols.length; vi++) {
                                    if (valueCols[vi].name === col.name) {
                                        vPos = vi;
                                        break;
                                    }
                                }
                                if (vPos === -1) return;
                                if (!e.shiftKey) {
                                    if (vPos + 1 < valueCols.length) {
                                        focusCell(idx, valueCols[vPos + 1].name);
                                    } else if (idx + 1 < rows.length) {
                                        focusCell(idx + 1, valueCols[0].name);
                                    }
                                } else {
                                    if (vPos - 1 >= 0) {
                                        focusCell(idx, valueCols[vPos - 1].name);
                                    } else if (idx - 1 >= 0) {
                                        focusCell(idx - 1, valueCols[valueCols.length - 1].name);
                                    }
                                }
                            } else if (e.key === 'Enter') {
                                e.preventDefault();
                                updateRowOutputs(idx, true);
                                if (idx === rows.length - 1) {
                                    rows.push(createBlankRow(schema));
                                    appendRowElement(rows.length - 1);
                                    onChange();
                                    if (valueCols.length > 0) {
                                        focusCell(rows.length - 1, valueCols[0].name);
                                    }
                                } else {
                                    focusCell(idx + 1, col.name);
                                }
                            }
                        });

                        td.appendChild(input);
                    } else {
                        td.className = 'sheet-formula-cell';
                        td.title = '= ' + col.expr + (col.prefUnits && col.prefUnits.length ? ' using ' + col.prefUnits.join(' ') : '');
                    }
                    tr.appendChild(td);
                })(schema.columns[c]);
            }

            tbodyEl.appendChild(tr);
            updateRowOutputs(rowIndex, true);
        }

        function renderTable() {
            tableContainerEl.innerHTML = '';
            if (!schema) return;

            var table = document.createElement('table');
            table.className = 'sheet-table';

            var thead = document.createElement('thead');
            var headerTr = document.createElement('tr');
            headerTr.className = 'sheet-header-row';

            for (var c = 0; c < schema.columns.length; c++) {
                var col = schema.columns[c];
                var th = document.createElement('th');
                th.className = col.kind === 'formula' ? 'sheet-th-formula' : 'sheet-th-value';
                if (col.kind === 'formula') {
                    th.title = col.name + ' = ' + col.expr + (col.prefUnits && col.prefUnits.length ? ' using ' + col.prefUnits.join(' ') : '');
                } else {
                    th.title = col.name;
                }
                th.innerHTML = '\\(' + latex_name(col.name) + '\\)';
                headerTr.appendChild(th);
            }
            thead.appendChild(headerTr);
            table.appendChild(thead);

            tbodyEl = document.createElement('tbody');
            table.appendChild(tbodyEl);
            tableContainerEl.appendChild(table);

            renderMath(thead);

            for (var r = 0; r < rows.length; r++) {
                appendRowElement(r);
            }
        }

        function openFromInput(inputText) {
            var sig = inputText || '';
            if (schema && inputSignature === sig) {
                show();
                return { ok: true };
            }

            var res = buildSchemaFromInput(sig);
            if (!res.ok) {
                return res;
            }

            schema = { columns: res.columns };
            initialRowSnapshot = Object.assign({}, res.initialRow);
            inputSignature = sig;
            rows = [Object.assign({}, res.initialRow), createBlankRow(schema)];
            renderTable();
            onChange();
            show();
            return { ok: true };
        }

        function show() {
            if (!viewEl) return;
            isOpen = true;
            viewEl.hidden = false;
            document.body.classList.add('spreadsheet-open');
            // Focus first cell of the blank row (row 1) if present, else row 0
            var valueCols = getValueColumns();
            if (valueCols.length > 0 && rows.length > 0) {
                var targetRow = rows.length > 1 ? rows.length - 1 : 0;
                focusCell(targetRow, valueCols[0].name);
            }
        }

        function hide() {
            if (!viewEl) return;
            isOpen = false;
            viewEl.hidden = true;
            document.body.classList.remove('spreadsheet-open');
            onClose();
        }

        function clear() {
            schema = null;
            initialRowSnapshot = null;
            inputSignature = null;
            rows = [];
            tbodyEl = null;
            if (tableContainerEl) {
                tableContainerEl.innerHTML = '';
            }
            hide();
        }

        function serialize() {
            if (!schema || !inputSignature) return null;
            return {
                inputSignature: inputSignature,
                rows: rows
            };
        }

        function restore(saved, currentInputText) {
            if (!saved || !saved.inputSignature || saved.inputSignature !== (currentInputText || '')) {
                return false;
            }
            var res = buildSchemaFromInput(saved.inputSignature);
            if (!res.ok) return false;

            schema = { columns: res.columns };
            initialRowSnapshot = Object.assign({}, res.initialRow);
            inputSignature = saved.inputSignature;
            rows = Array.isArray(saved.rows) && saved.rows.length > 0
                ? saved.rows
                : [Object.assign({}, res.initialRow), createBlankRow(schema)];
            renderTable();
            return true;
        }

        function getExportData() {
            if (!schema) return null;
            return buildExportData(schema, rows, initialRowSnapshot);
        }

        if (tabCalcBtn) {
            tabCalcBtn.addEventListener('click', hide);
        }

        return {
            openFromInput: openFromInput,
            show: show,
            hide: hide,
            clear: clear,
            isOpen: function () { return isOpen; },
            serialize: serialize,
            restore: restore,
            getExportData: getExportData
        };
    }

    return {
        buildSchemaFromInput: buildSchemaFromInput,
        evaluateRow: evaluateRow,
        buildExportData: buildExportData,
        formatExportMarkdown: formatExportMarkdown,
        formatExportHtmlTable: formatExportHtmlTable,
        formatExportStandaloneHtml: formatExportStandaloneHtml,
        createController: createController
    };
}));
