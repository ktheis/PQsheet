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

    function formatExactDecimal(val) {
        if (!isFinite(val)) return String(val);
        if (Math.abs(val) < 1e-12) return '0';
        var rounded = Number(val.toPrecision(6));
        return String(rounded);
    }

    /**
     * Compute sample statistics (n, average, sample standard deviation s)
     * for a selection of evaluated cells in a single column.
     * Each item may be a Q instance or { q: Q|null, error: string|null }.
     */
    function computeColumnStats(items) {
        var validQs = [];
        var errorCount = 0;
        var list = items || [];

        for (var i = 0; i < list.length; i++) {
            var item = list[i];
            if (!item) continue;
            if (item instanceof Q) {
                validQs.push(item);
            } else if (item.error) {
                errorCount++;
            } else if (item.q) {
                validQs.push(item.q);
            }
        }

        var n = validQs.length;
        if (n === 0) {
            return {
                ok: true,
                n: 0,
                mean: null,
                sd: null,
                meanText: '',
                sdText: null,
                unitAscii: '',
                sdUnitAscii: '',
                errorCount: errorCount
            };
        }

        // Choose first non-zero (or dimensioned) quantity as unit reference
        var refIdx = 0;
        for (var r = 0; r < n; r++) {
            if (toNum(validQs[r].number) !== 0 || !validQs[r].units.isUnity()) {
                refIdx = r;
                break;
            }
        }
        var refQ = validQs[refIdx];

        // Check dimensional compatibility across all selected quantities
        for (var k = 0; k < n; k++) {
            var qk = validQs[k];
            if ((toNum(qk.number) !== 0 || !qk.units.isUnity()) && !qk.units.equals(refQ.units)) {
                return {
                    ok: false,
                    error: 'Incompatible units in selection',
                    n: n,
                    errorCount: errorCount
                };
            }
        }

        // Compute average Q using quantity arithmetic to inherit preferred units & uncertainty
        var sumQ = refQ;
        for (var j = 0; j < n; j++) {
            if (j === refIdx) continue;
            sumQ = sumQ.add(validQs[j]);
        }
        var avgQ = sumQ.div(new Q(n));
        if (refQ.prefu && refQ.prefu.has('°aC')) {
            avgQ.prefu = new Set(avgQ.prefu);
            avgQ.prefu.add('°aC');
        }

        // Determine display unit spec (fallback to refQ when mean is exactly 0)
        var spec = (toNum(avgQ.number) === 0 && !refQ.units.isUnity())
            ? extractUnitSpec(refQ)
            : extractUnitSpec(avgQ);

        // Convert each quantity to numeric value in the chosen display unit
        var vals = [];
        var unitScale = (!spec.dimensionless && !spec.isCelsiusAbs && spec.unitQ)
            ? toNum(spec.unitQ.number)
            : 1;

        for (var m = 0; m < n; m++) {
            var qm = validQs[m];
            if (spec.dimensionless) {
                vals.push(toNum(qm.number));
            } else if (spec.isCelsiusAbs) {
                vals.push(toNum(qm.number) - 273.15);
            } else {
                vals.push(toNum(qm.number) / unitScale);
            }
        }

        var sum = 0;
        for (var a = 0; a < n; a++) sum += vals[a];
        var mean = sum / n;

        var sd = null;
        if (n >= 3) {
            var sumSq = 0;
            for (var b = 0; b < n; b++) {
                var diff = vals[b] - mean;
                sumSq += diff * diff;
            }
            sd = Math.sqrt(sumSq / (n - 1));
        }

        var avgUncertInUnit = toNum(avgQ.uncert) / unitScale;
        var meanNumText;
        if (avgUncertInUnit > 0) {
            var meanSf = sigfig(mean, avgUncertInUnit);
            meanNumText = ascii_number(mean, meanSf);
        } else {
            meanNumText = formatExactDecimal(mean);
        }

        var meanUnit = spec.dimensionless ? '' : spec.unitAscii;
        var meanText = meanUnit ? (meanNumText + ' ' + meanUnit) : meanNumText;

        var sdUnit = spec.dimensionless ? '' : (spec.isCelsiusAbs ? '°ΔC' : spec.unitAscii);
        var sdText = null;
        if (sd !== null) {
            var sdNumText;
            if (sd === 0 || sd < 1e-15 * Math.max(1, Math.abs(mean))) {
                sdNumText = '0';
                sd = 0;
            } else {
                sdNumText = ascii_number(sd, 3);
            }
            sdText = sdUnit ? (sdNumText + ' ' + sdUnit) : sdNumText;
        }

        return {
            ok: true,
            n: n,
            mean: mean,
            sd: sd,
            meanText: meanText,
            sdText: sdText,
            unitAscii: meanUnit,
            sdUnitAscii: sdUnit,
            errorCount: errorCount
        };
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
        var statsBarEl = options.statsBarEl || null;
        var tabCalcBtn = options.tabCalcBtn;
        var renderMath = options.renderMath || function () {};
        var onChange = options.onChange || function () {};
        var onClose = options.onClose || function () {};

        var schema = null;
        var initialRowSnapshot = null;
        var inputSignature = null;
        var rows = []; // Array of { colName: rawInputString }
        var rowEvals = []; // Cached evaluateRow results per row
        var isOpen = false;
        var tableEl = null;
        var headerTrEl = null;
        var tbodyEl = null;

        // Column selection state
        var selectedCol = -1;
        var selectedRows = new Set();
        var anchorRow = null;
        var explicitSelection = false;
        var dragState = null;

        function getValueColumns() {
            if (!schema) return [];
            return schema.columns.filter(function (c) { return c.kind === 'value'; });
        }

        function isSelectionVisible() {
            return selectedCol >= 0 && (selectedRows.size >= 2 || (explicitSelection && selectedRows.size >= 1));
        }

        function clearSelection() {
            selectedCol = -1;
            selectedRows = new Set();
            anchorRow = null;
            explicitSelection = false;
            dragState = null;
            if (tableEl) {
                tableEl.classList.remove('sheet-selecting');
            }
            updateSelectionUI();
        }

        function updateSelectionUI() {
            var visible = isSelectionVisible();

            if (headerTrEl && schema) {
                for (var hc = 0; hc < headerTrEl.children.length; hc++) {
                    headerTrEl.children[hc].classList.toggle('sheet-th-selected', visible && hc === selectedCol);
                }
            }

            if (tbodyEl && schema) {
                for (var r = 0; r < tbodyEl.children.length; r++) {
                    var tr = tbodyEl.children[r];
                    for (var c = 0; c < tr.children.length; c++) {
                        var isSel = visible && c === selectedCol && selectedRows.has(r);
                        tr.children[c].classList.toggle('sheet-cell-selected', isSel);
                    }
                }
            }

            if (!statsBarEl) return;

            if (!schema || !visible || selectedCol < 0 || selectedCol >= schema.columns.length) {
                statsBarEl.innerHTML = '<span class="sheet-stats-hint">Select cells in a column (drag or Ctrl+click) to see n, average, and sample standard deviation.</span>';
                return;
            }

            var col = schema.columns[selectedCol];
            var sortedRows = Array.from(selectedRows).sort(function (a, b) { return a - b; });
            var items = [];
            for (var i = 0; i < sortedRows.length; i++) {
                var rIdx = sortedRows[i];
                var ev = rowEvals[rIdx];
                if (!ev && rIdx >= 0 && rIdx < rows.length) {
                    ev = evaluateRow(schema, rows[rIdx]);
                    rowEvals[rIdx] = ev;
                }
                if (ev) {
                    items.push({
                        q: ev.quantities[col.name] || null,
                        error: ev.errors[col.name] || null
                    });
                }
            }

            var stats = computeColumnStats(items);
            var htmlParts = [];
            htmlParts.push('<span class="sheet-stats-col">\\(' + latex_name(col.name) + '\\)</span>');

            if (!stats.ok) {
                htmlParts.push('<span class="sheet-stats-error">' + escapeHtml(stats.error) + '</span>');
            } else if (stats.n === 0) {
                htmlParts.push('<span class="sheet-stats-item"><span class="sheet-stats-label">n</span> = <span class="sheet-stats-val">0</span></span>');
                if (stats.errorCount > 0) {
                    htmlParts.push('<span class="sheet-stats-warn">(' + stats.errorCount + ' error ' + (stats.errorCount === 1 ? 'cell' : 'cells') + ' skipped)</span>');
                } else {
                    htmlParts.push('<span class="sheet-stats-hint">No numeric values in selection</span>');
                }
            } else {
                var meanTitle = 'Sample average: ' + stats.mean + (stats.unitAscii ? ' ' + stats.unitAscii : '');

                htmlParts.push('<span class="sheet-stats-item"><span class="sheet-stats-label">n</span> = <span class="sheet-stats-val">' + stats.n + '</span></span>');
                htmlParts.push('<span class="sheet-stats-item" title="' + escapeHtml(meanTitle) + '"><span class="sheet-stats-label">avg</span> = <span class="sheet-stats-val">' + escapeHtml(stats.meanText) + '</span></span>');
                if (stats.sdText !== null) {
                    var sdTitle = 'Sample standard deviation (n - 1): ' + stats.sd + (stats.sdUnitAscii ? ' ' + stats.sdUnitAscii : '');
                    htmlParts.push('<span class="sheet-stats-item" title="' + escapeHtml(sdTitle) + '"><span class="sheet-stats-label">s</span> = <span class="sheet-stats-val">' + escapeHtml(stats.sdText) + '</span></span>');
                }

                if (stats.errorCount > 0) {
                    htmlParts.push('<span class="sheet-stats-warn">(' + stats.errorCount + ' error ' + (stats.errorCount === 1 ? 'cell' : 'cells') + ' skipped)</span>');
                }
            }

            htmlParts.push('<button type="button" class="sheet-stats-clear" title="Clear selection (Esc)">Clear</button>');
            statsBarEl.innerHTML = htmlParts.join('');
            renderMath(statsBarEl);

            var clearBtn = statsBarEl.querySelector('.sheet-stats-clear');
            if (clearBtn) {
                clearBtn.addEventListener('click', clearSelection);
            }
        }

        function getRowIndexFromClientY(clientY) {
            if (!tbodyEl || tbodyEl.children.length === 0) return -1;
            var count = tbodyEl.children.length;
            var firstRect = tbodyEl.children[0].getBoundingClientRect();
            if (clientY < firstRect.top) return 0;
            for (var r = 0; r < count; r++) {
                var rect = tbodyEl.children[r].getBoundingClientRect();
                if (clientY >= rect.top && clientY <= rect.bottom) {
                    return r;
                }
            }
            return count - 1;
        }

        function blurTableInput() {
            if (tableEl && document.activeElement && tableEl.contains(document.activeElement)) {
                document.activeElement.blur();
            }
        }

        function handleCellMouseDown(e, rowIndex, colIndex, colKind) {
            if (e.button !== 0) return;

            var isCtrl = e.ctrlKey || e.metaKey;
            var isShift = e.shiftKey;

            if (isCtrl) {
                e.preventDefault();
                blurTableInput();
                var dragMode = 'add';
                if (selectedCol !== colIndex) {
                    selectedCol = colIndex;
                    selectedRows = new Set([rowIndex]);
                    dragMode = 'add';
                } else if (!isSelectionVisible() && selectedRows.size === 1 && selectedRows.has(rowIndex)) {
                    // Clicking an unfocused/editing cell with Ctrl selects it rather than toggling it off
                    dragMode = 'add';
                } else if (selectedRows.has(rowIndex)) {
                    selectedRows.delete(rowIndex);
                    dragMode = 'remove';
                } else {
                    selectedRows.add(rowIndex);
                    dragMode = 'add';
                }
                anchorRow = rowIndex;
                explicitSelection = true;
                dragState = {
                    colIndex: colIndex,
                    anchorRow: rowIndex,
                    active: true,
                    mode: dragMode,
                    baseRows: new Set(selectedRows)
                };
                if (tableEl) tableEl.classList.add('sheet-selecting');
                updateSelectionUI();
                return;
            }

            if (isShift) {
                e.preventDefault();
                blurTableInput();
                if (selectedCol === colIndex && anchorRow !== null) {
                    var lo = Math.min(anchorRow, rowIndex);
                    var hi = Math.max(anchorRow, rowIndex);
                    selectedRows = new Set();
                    for (var r = lo; r <= hi; r++) selectedRows.add(r);
                } else {
                    selectedCol = colIndex;
                    anchorRow = rowIndex;
                    selectedRows = new Set([rowIndex]);
                }
                explicitSelection = true;
                updateSelectionUI();
                return;
            }

            // Plain left mouse down: allow single-cell text editing/selection,
            // and activate column range drag if pointer moves to another row.
            selectedCol = colIndex;
            anchorRow = rowIndex;
            selectedRows = new Set([rowIndex]);
            explicitSelection = (colKind === 'formula');
            dragState = {
                colIndex: colIndex,
                anchorRow: rowIndex,
                active: false,
                mode: 'replace',
                baseRows: new Set()
            };
            updateSelectionUI();
        }

        function handleWindowMouseMove(e) {
            if (!dragState || !isOpen || !tbodyEl) return;
            var hoverRow = getRowIndexFromClientY(e.clientY);
            if (hoverRow === -1) return;

            if (!dragState.active) {
                if (hoverRow === dragState.anchorRow) return;
                dragState.active = true;
                explicitSelection = true;
                blurTableInput();
                if (window.getSelection) {
                    try { window.getSelection().removeAllRanges(); } catch (err) {}
                }
                if (tableEl) tableEl.classList.add('sheet-selecting');
            }

            var lo = Math.min(dragState.anchorRow, hoverRow);
            var hi = Math.max(dragState.anchorRow, hoverRow);
            var nextRows;
            if (dragState.mode === 'replace') {
                nextRows = new Set();
                for (var r1 = lo; r1 <= hi; r1++) nextRows.add(r1);
            } else if (dragState.mode === 'add') {
                nextRows = new Set(dragState.baseRows);
                for (var r2 = lo; r2 <= hi; r2++) nextRows.add(r2);
            } else {
                nextRows = new Set(dragState.baseRows);
                for (var r3 = lo; r3 <= hi; r3++) nextRows.delete(r3);
            }

            selectedCol = dragState.colIndex;
            selectedRows = nextRows;
            updateSelectionUI();
        }

        function handleWindowMouseUp() {
            if (!dragState) return;
            dragState = null;
            if (tableEl) tableEl.classList.remove('sheet-selecting');
        }

        function handleHeaderClick(colIndex) {
            if (!schema || colIndex < 0 || colIndex >= schema.columns.length) return;
            var col = schema.columns[colIndex];
            var nonBlankRows = [];
            for (var r = 0; r < rows.length; r++) {
                var ev = rowEvals[r];
                if (!ev) {
                    ev = evaluateRow(schema, rows[r]);
                    rowEvals[r] = ev;
                }
                if (ev.quantities[col.name] || ev.errors[col.name]) {
                    nonBlankRows.push(r);
                }
            }
            if (nonBlankRows.length === 0) {
                clearSelection();
                return;
            }
            // Toggle off if all non-blank rows in this column are already selected
            var alreadyAllSelected = (
                isSelectionVisible() &&
                selectedCol === colIndex &&
                selectedRows.size === nonBlankRows.length &&
                nonBlankRows.every(function (rIdx) { return selectedRows.has(rIdx); })
            );
            if (alreadyAllSelected) {
                clearSelection();
                return;
            }
            blurTableInput();
            selectedCol = colIndex;
            selectedRows = new Set(nonBlankRows);
            anchorRow = nonBlankRows[0];
            explicitSelection = true;
            updateSelectionUI();
        }

        function updateRowOutputs(rowIndex, showInputErrors) {
            if (!tbodyEl || !schema || rowIndex < 0 || rowIndex >= rows.length) return;
            var tr = tbodyEl.children[rowIndex];
            if (!tr) return;

            var evalRes = evaluateRow(schema, rows[rowIndex]);
            rowEvals[rowIndex] = evalRes;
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

            if (isSelectionVisible() && selectedRows.has(rowIndex)) {
                updateSelectionUI();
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
                (function (col, colIndex) {
                    var td = document.createElement('td');
                    td.addEventListener('mousedown', function (e) {
                        var idx = Array.prototype.indexOf.call(tbodyEl.children, tr);
                        if (idx === -1) return;
                        handleCellMouseDown(e, idx, colIndex, col.kind);
                    });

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
                })(schema.columns[c], c);
            }

            tbodyEl.appendChild(tr);
            updateRowOutputs(rowIndex, true);
        }

        function renderTable() {
            tableContainerEl.innerHTML = '';
            rowEvals = [];
            tableEl = null;
            headerTrEl = null;
            tbodyEl = null;
            clearSelection();
            if (!schema) return;

            var table = document.createElement('table');
            table.className = 'sheet-table';
            tableEl = table;

            var thead = document.createElement('thead');
            var headerTr = document.createElement('tr');
            headerTr.className = 'sheet-header-row';
            headerTrEl = headerTr;

            for (var c = 0; c < schema.columns.length; c++) {
                (function (col, colIndex) {
                    var th = document.createElement('th');
                    th.className = col.kind === 'formula' ? 'sheet-th-formula' : 'sheet-th-value';
                    var baseTitle = col.kind === 'formula'
                        ? (col.name + ' = ' + col.expr + (col.prefUnits && col.prefUnits.length ? ' using ' + col.prefUnits.join(' ') : ''))
                        : col.name;
                    th.title = baseTitle + ' (click to select column)';
                    th.innerHTML = '\\(' + latex_name(col.name) + '\\)';
                    th.addEventListener('click', function () {
                        handleHeaderClick(colIndex);
                    });
                    headerTr.appendChild(th);
                })(schema.columns[c], c);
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
            updateSelectionUI();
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
            rowEvals = [];
            tableEl = null;
            headerTrEl = null;
            tbodyEl = null;
            if (tableContainerEl) {
                tableContainerEl.innerHTML = '';
            }
            clearSelection();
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

        if (tableContainerEl) {
            tableContainerEl.addEventListener('mousedown', function (e) {
                if (e.target === tableContainerEl) {
                    clearSelection();
                }
            });
        }

        if (typeof window !== 'undefined') {
            window.addEventListener('mousemove', handleWindowMouseMove);
            window.addEventListener('mouseup', handleWindowMouseUp);
        }

        if (typeof document !== 'undefined') {
            document.addEventListener('keydown', function (e) {
                if (!isOpen) return;
                if (e.key === 'Escape' && isSelectionVisible()) {
                    clearSelection();
                }
            });
        }

        updateSelectionUI();

        return {
            openFromInput: openFromInput,
            show: show,
            hide: hide,
            clear: clear,
            clearSelection: clearSelection,
            isOpen: function () { return isOpen; },
            serialize: serialize,
            restore: restore,
            getExportData: getExportData
        };
    }

    return {
        buildSchemaFromInput: buildSchemaFromInput,
        evaluateRow: evaluateRow,
        computeColumnStats: computeColumnStats,
        buildExportData: buildExportData,
        formatExportMarkdown: formatExportMarkdown,
        formatExportHtmlTable: formatExportHtmlTable,
        formatExportStandaloneHtml: formatExportStandaloneHtml,
        createController: createController
    };
}));
