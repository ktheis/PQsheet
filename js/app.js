// morespace/js/app.js - Minimal Python-style Application Controller for PQcalc
(function () {
    'use strict';

    var STORAGE_KEY = 'pqcalc_morespace_session';

    // Application State
    var appState = new Calculator.State();
    var inputLogHistory = [];
    var briefLogHistory = [];
    var historyStack = [];
    var historyStep = 0;
    var suppressPopstateCount = 0;

    // DOM Elements
    var commandsTextarea = document.getElementById('commands');
    var outputContainer = document.getElementById('output-container');
    var welcomeBox = document.getElementById('welcome-box');
    var selectUnits = document.getElementById('select-units');
    var selectFunctions = document.getElementById('select-functions');
    var selectSymbols = document.getElementById('select-symbols');
    var selectConstants = document.getElementById('select-constants');

    var btnCalculate = document.getElementById('btn-calculate');
    var btnReset = document.getElementById('btn-reset');
    var btnResubmit = document.getElementById('btn-resubmit');
    var btnExport = document.getElementById('btn-export');
    var btnHelp = document.getElementById('btn-help');
    var btnSpreadsheet = document.getElementById('btn-spreadsheet');

    var exportModal = document.getElementById('export-modal');
    var sheetExportModal = document.getElementById('sheet-export-modal');
    var sheetPrintArea = document.getElementById('sheet-print-area');
    var btnSheetExport = document.getElementById('btn-sheet-export');
    var spreadsheetView = document.getElementById('spreadsheet-view');
    var spreadsheetContainer = document.getElementById('spreadsheet-container');
    var spreadsheetStatsBar = document.getElementById('spreadsheet-stats-bar');
    var tabCalculator = document.getElementById('tab-calculator');
    var tabSheetManual = document.getElementById('tab-sheet-manual');
    var manualView = document.getElementById('manual-view');
    var manualContainer = document.getElementById('manual-container');
    var tabManualCalculator = document.getElementById('tab-manual-calculator');
    var tabManualSpreadsheet = document.getElementById('tab-manual-spreadsheet');
    var btnManualToggleAll = document.getElementById('btn-manual-toggle-all');
    var btnManualPrint = document.getElementById('btn-manual-print');
    var spreadsheetController = null;
    var manualController = null;
    var lastSheetExportData = null;

    // 1. insertAtCaret - Global function for inserting text at textarea caret
    window.insertAtCaret = function (areaId, text, backup) {
        backup = backup || 0;
        var txtarea = document.getElementById(areaId);
        if (!txtarea) return;

        var scrollPos = txtarea.scrollTop;
        var startPos = txtarea.selectionStart;
        var endPos = txtarea.selectionEnd;

        if (typeof startPos !== 'number') {
            startPos = txtarea.value.length;
            endPos = txtarea.value.length;
        }

        var front = txtarea.value.substring(0, startPos);
        var back = txtarea.value.substring(endPos, txtarea.value.length);
        txtarea.value = front + text + back;

        var newPos = startPos + text.length - backup;
        txtarea.selectionStart = newPos;
        txtarea.selectionEnd = newPos;
        txtarea.focus();
        txtarea.scrollTop = scrollPos;
    };

    // 2. Populate Dropdowns (matching form.py)
    function initSelectors() {
        // units
        if (selectUnits && Quantities && Quantities.known_units) {
            var unitList = Object.keys(Quantities.known_units).concat(['°ΔC', '°aC']);
            unitList.sort(function (a, b) {
                return a.toLowerCase().localeCompare(b.toLowerCase());
            });
            for (var i = 0; i < unitList.length; i++) {
                var opt = document.createElement('option');
                opt.value = unitList[i];
                opt.textContent = unitList[i];
                selectUnits.appendChild(opt);
            }
            selectUnits.addEventListener('change', function () {
                if (this.value) {
                    window.insertAtCaret('commands', this.value, 0);
                    this.selectedIndex = 0;
                }
            });
        }

        // functions
        if (selectFunctions && Quantities && Quantities.functions) {
            var funcList = Object.keys(Quantities.functions).map(function (f) {
                return f + '()';
            });
            funcList.push('using  ');
            funcList.push('in  ');
            for (var j = 0; j < funcList.length; j++) {
                var fOpt = document.createElement('option');
                fOpt.value = funcList[j];
                fOpt.textContent = funcList[j];
                selectFunctions.appendChild(fOpt);
            }
            selectFunctions.addEventListener('change', function () {
                if (this.value) {
                    var backup = this.value.endsWith('()') || this.value.endsWith('  ') ? 1 : 0;
                    window.insertAtCaret('commands', this.value, backup);
                    this.selectedIndex = 0;
                }
            });
        }

        // symbols
        if (selectSymbols) {
            var symbolList = ["°", "μ", "ΔHf°", " ％", "ν", "Δ", "ℎνλ", "ΔᵣG°", "ρ", "∞", "ΦΨ"];
            for (var k = 0; k < symbolList.length; k++) {
                var sOpt = document.createElement('option');
                sOpt.value = symbolList[k];
                sOpt.textContent = symbolList[k];
                selectSymbols.appendChild(sOpt);
            }
            selectSymbols.addEventListener('change', function () {
                if (this.value) {
                    window.insertAtCaret('commands', this.value, 0);
                    this.selectedIndex = 0;
                }
            });
        }

        // constants
        if (selectConstants) {
            var constList = [
                { label: 'Speed of light', value: 'c0 = 299792458 m/s\n' },
                { label: 'Planck', value: 'ℎ = 6.62607015E-34 J s\n' },
                { label: 'Avogadro', value: 'N_A = 6.02214076E23 /mol\n' },
                { label: 'Boltzmann', value: 'k_B = 1.380649E-23 J/K\n' },
                { label: 'Gas constant', value: 'R = 8.314463 J/(K mol)\n' },
                { label: 'elem. charge', value: 'e = 1.602176634E-19 C\n' },
                { label: 'Faraday', value: 'ℱ = 9.64853321e4 C/mol\n' }
            ];
            for (var m = 0; m < constList.length; m++) {
                var cOpt = document.createElement('option');
                cOpt.value = constList[m].value;
                cOpt.textContent = constList[m].label;
                selectConstants.appendChild(cOpt);
            }
            selectConstants.addEventListener('change', function () {
                if (this.value) {
                    window.insertAtCaret('commands', this.value, 0);
                    this.selectedIndex = 0;
                }
            });
        }
    }

    // 3. Render KaTeX inside an element
    function renderMath(element) {
        if (window.renderMathInElement) {
            renderMathInElement(element, {
                delimiters: [
                    { left: "$$", right: "$$", display: true },
                    { left: "\\[", right: "\\]", display: true },
                    { left: "\\(", right: "\\)", display: false }
                ],
                throwOnError: false
            });
        }
    }

    // 4. Strip HTML tags for LibreTexts export
    function stripHtml(text) {
        var result = [];
        var html = false;
        var c_old = ' ';
        for (var i = 0; i < text.length; i++) {
            var c = text[i];
            if (c === '<') {
                html = true;
            } else if (c === '>' && c_old !== '-' && c_old !== '=') {
                html = false;
            } else if (!html) {
                result.push(c);
            }
            c_old = c;
        }
        return result.join('')
            .replace(/\\\)\s*\\\(/g, '')
            .replace(/}\\\)\\\(\\ce{/g, '')
            .replace(/\r\n\r\n\r\n/g, '\r\n');
    }

    // 5. Execute Calculation
    function runCalculation() {
        var input = commandsTextarea.value;
        if (!input || !input.trim()) return;

        // Snapshot state prior to this calculation
        var snapshot = {
            state: new Calculator.State(appState),
            inputLogHistory: inputLogHistory.slice(),
            briefLogHistory: briefLogHistory.slice(),
            commandText: input
        };

        try {
            var res = Calculator.calc(appState, input);
            appState = res.state;

            // Commit snapshot to history and update browser navigation
            historyStack.push(snapshot);
            historyStep++;
            try {
                history.pushState({ step: historyStep }, document.title);
            } catch (e) {
                // Ignore if history API is restricted in sandbox
            }

            if (welcomeBox) {
                welcomeBox.style.display = 'none';
            }

            if (res.linespace) {
                outputContainer.style.lineHeight = res.linespace;
            }

            // Automatically compress previous calculation steps to brief report
            var prevSteps = outputContainer.querySelectorAll('.calc-step');
            if (prevSteps.length > 0) {
                var lastPrev = prevSteps[prevSteps.length - 1];
                if (lastPrev._setMode) {
                    lastPrev._setMode(false);
                }
            }

            // Create step element (no border box, no toggle button)
            var stepElem = document.createElement('div');
            stepElem.className = 'calc-step';
            stepElem._verboseWork = res.verbose_work;
            stepElem._briefWork = res.brief_work;

            stepElem._setMode = function (isVerbose) {
                stepElem._isVerbose = isVerbose;
                stepElem.innerHTML = isVerbose ? stepElem._verboseWork : stepElem._briefWork;
                renderMath(stepElem);
            };

            stepElem._setMode(true); // Latest step starts in verbose mode
            outputContainer.appendChild(stepElem);

            // Accumulate logs
            if (res.input_log) {
                inputLogHistory.push(res.input_log);
            }
            if (res.brief_work) {
                briefLogHistory.push(res.brief_work);
            }

            // Save to localStorage
            updateSpreadsheetButton();
            saveState();

            // Clear input, reset rows, and focus
            commandsTextarea.value = '';
            commandsTextarea.rows = 3;
            commandsTextarea.focus();

            // Scroll commands textarea into view smoothly (matching form.py)
            commandsTextarea.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        } catch (err) {
            console.error('Calculation error:', err);
            var errElem = document.createElement('div');
            errElem.style.color = 'red';
            errElem.innerHTML = '<strong>Error:</strong> ' + err.message;
            outputContainer.appendChild(errElem);
        }
    }

    // 6. Undo Calculation Step (via Browser Back or Ctrl+Z)
    function undoStep() {
        if (historyStack.length === 0) return false;
        var snapshot = historyStack.pop();

        // Restore state
        appState = snapshot.state;
        inputLogHistory = snapshot.inputLogHistory;
        briefLogHistory = snapshot.briefLogHistory;
        outputContainer.style.lineHeight = appState.flags.has('__scrunch__') ? '60%' : '120%';

        // Remove last calculation step from DOM
        var steps = outputContainer.querySelectorAll('.calc-step');
        if (steps.length > 0) {
            steps[steps.length - 1].remove();
        }

        // Re-expand the newly revealed latest step to verbose mode
        var remainingSteps = outputContainer.querySelectorAll('.calc-step');
        if (remainingSteps.length > 0) {
            var newLast = remainingSteps[remainingSteps.length - 1];
            if (newLast._setMode) {
                newLast._setMode(true);
            }
        }

        // Restore welcome box if no calculation steps remain
        if (outputContainer.querySelectorAll('.calc-step').length === 0 && welcomeBox) {
            welcomeBox.style.display = 'block';
        }

        // Put the undone command back into the editor
        if (typeof snapshot.commandText === 'string') {
            commandsTextarea.value = snapshot.commandText;
            commandsTextarea.focus();
            commandsTextarea.selectionStart = commandsTextarea.value.length;
            commandsTextarea.selectionEnd = commandsTextarea.value.length;
        }

        updateSpreadsheetButton();
        saveState();
        return true;
    }

    function triggerUndo() {
        if (historyStack.length === 0) return;
        undoStep();
        if (historyStep > 0) {
            historyStep--;
        }
        suppressPopstateCount++;
        try {
            history.back();
        } catch (e) {
            suppressPopstateCount--;
        }
    }

    // 7. Reset Session
    function clearSlate() {
        appState = new Calculator.State();
        inputLogHistory = [];
        briefLogHistory = [];
        historyStack = [];
        historyStep = 0;
        try {
            history.replaceState({ step: 0 }, document.title);
        } catch (e) {
            // Ignore
        }

        outputContainer.innerHTML = '';
        outputContainer.style.lineHeight = '120%';
        if (welcomeBox) {
            welcomeBox.style.display = 'block';
        }
        commandsTextarea.value = '';
        commandsTextarea.rows = 3;
        if (spreadsheetController) {
            spreadsheetController.clear();
        }
        updateSpreadsheetButton();
        localStorage.removeItem(STORAGE_KEY);
    }

    function resetSession() {
        if (inputLogHistory.length > 0 && !confirm('Are you sure you want to reset all calculations?')) {
            return;
        }
        clearSlate();
        commandsTextarea.focus();
    }

    // 8. Resubmit Input History (inside Export modal)
    function resubmitHistory() {
        var allInput = inputLogHistory.join('');
        if (!allInput.trim()) {
            alert('No previous calculation commands to resubmit.');
            return;
        }
        closeExportModal();
        clearSlate();
        commandsTextarea.rows = Math.max(3, allInput.split('\n').length, Math.floor(allInput.length / 80));
        commandsTextarea.value = allInput;
        commandsTextarea.focus();
        commandsTextarea.selectionStart = commandsTextarea.value.length;
        commandsTextarea.selectionEnd = commandsTextarea.value.length;
    }

    // 9. LocalStorage Session Persistence
    function updateSpreadsheetButton() {
        var hasHistory = inputLogHistory.length > 0;
        if (btnSpreadsheet) {
            btnSpreadsheet.disabled = !hasHistory;
        }
        if (manualController) {
            manualController.setSpreadsheetEnabled(hasHistory);
        }
    }

    function saveState() {
        try {
            var data = {
                inputLog: inputLogHistory.join(''),
                spreadsheet: spreadsheetController ? spreadsheetController.serialize() : null,
                timestamp: Date.now()
            };
            localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
        } catch (e) {
            // Ignore if localStorage is disabled
        }
    }

    function loadSavedState() {
        try {
            var raw = localStorage.getItem(STORAGE_KEY);
            if (raw) {
                var data = JSON.parse(raw);
                if (data && data.inputLog && data.inputLog.trim()) {
                    var savedSheet = data.spreadsheet || null;
                    commandsTextarea.value = data.inputLog;
                    runCalculation();
                    if (savedSheet && spreadsheetController) {
                        spreadsheetController.restore(savedSheet, inputLogHistory.join(''));
                        saveState();
                    }
                }
            }
        } catch (e) {
            // Ignore
        }
    }

    // 10. Export Modal Handling
    function openExportModal() {
        var inputPre = document.getElementById('export-input-log');
        var knownPre = document.getElementById('export-known');
        var logbookDiv = document.getElementById('export-logbook');
        var libreDiv = document.getElementById('export-libretexts');
        var shareLink = document.getElementById('export-share-link');

        var fullInput = inputLogHistory.join('');
        var fullBriefLog = briefLogHistory.join('\n');
        var knownList = [];
        for (var k in appState.variables) {
            knownList.push(k + " = " + Quantities.ascii_qvalue(appState.variables[k]));
        }

        if (inputPre) inputPre.textContent = fullInput || '(No inputs yet)';
        if (knownPre) knownPre.textContent = knownList.join('\n') || '(No quantities defined yet)';
        if (logbookDiv) {
            logbookDiv.innerHTML = fullBriefLog || '<p><em>No calculation log</em></p>';
            renderMath(logbookDiv);
        }
        if (libreDiv) {
            libreDiv.textContent = stripHtml(fullBriefLog);
        }
        if (shareLink) {
            var encoded = encodeURIComponent(fullInput);
            var url = window.location.origin + window.location.pathname + '?prefill=' + encoded;
            shareLink.value = url;
        }

        exportModal.classList.add('active');
    }

    function closeExportModal() {
        exportModal.classList.remove('active');
    }

    // 11. User Manual Tab Handling
    function initManual() {
        if (window.Manual && manualView && manualContainer) {
            manualController = window.Manual.createController({
                viewEl: manualView,
                containerEl: manualContainer,
                tabCalcBtn: tabManualCalculator,
                tabSheetBtn: tabManualSpreadsheet,
                toggleAllBtn: btnManualToggleAll,
                printBtn: btnManualPrint,
                renderMath: renderMath,
                onOpenCalculator: function () {
                    if (commandsTextarea) commandsTextarea.focus();
                },
                onOpenSpreadsheet: function () {
                    openSpreadsheet();
                },
                onTryExample: function (code) {
                    if (!commandsTextarea) return;
                    commandsTextarea.value = code;
                    commandsTextarea.rows = Math.max(3, code.split('\n').length);
                    commandsTextarea.focus();
                    commandsTextarea.selectionStart = commandsTextarea.value.length;
                    commandsTextarea.selectionEnd = commandsTextarea.value.length;
                    commandsTextarea.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                }
            });
        }
    }

    function openManual() {
        if (spreadsheetController && spreadsheetController.isOpen()) {
            spreadsheetController.close();
        }
        if (manualController) {
            manualController.open();
        }
    }

    // 12. Spreadsheet Tab Handling
    function initSpreadsheet() {
        if (window.Spreadsheet && spreadsheetView && spreadsheetContainer) {
            spreadsheetController = window.Spreadsheet.createController({
                viewEl: spreadsheetView,
                tableContainerEl: spreadsheetContainer,
                statsBarEl: spreadsheetStatsBar,
                tabCalcBtn: tabCalculator,
                renderMath: renderMath,
                onChange: saveState,
                onClose: function () {
                    if (commandsTextarea) commandsTextarea.focus();
                }
            });
        }
    }

    function openSpreadsheet() {
        if (!spreadsheetController) return;
        var res = spreadsheetController.openFromInput(inputLogHistory.join(''));
        if (!res.ok) {
            alert(res.error);
        }
    }

    function renderKatexInline(tex, fallback) {
        if (window.katex && window.katex.renderToString) {
            try {
                return window.katex.renderToString(tex, { throwOnError: false });
            } catch (e) {
                // fall through
            }
        }
        return String(fallback || tex)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    }

    function downloadTextFile(filename, content, mimeType) {
        var blob = new Blob([content], { type: mimeType });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    }

    function openSheetExportModal() {
        if (!spreadsheetController || !sheetExportModal || !window.Spreadsheet) return;
        var exportData = spreadsheetController.getExportData();
        if (!exportData) return;
        lastSheetExportData = exportData;

        var previewDiv = document.getElementById('sheet-export-preview');
        var mdPre = document.getElementById('sheet-export-markdown');

        var tableHtml = window.Spreadsheet.formatExportHtmlTable(exportData, renderKatexInline);
        if (previewDiv) {
            previewDiv.innerHTML = tableHtml;
        }
        if (mdPre) {
            mdPre.textContent = window.Spreadsheet.formatExportMarkdown(exportData);
        }
        sheetExportModal.classList.add('active');
    }

    function closeSheetExportModal() {
        if (sheetExportModal) {
            sheetExportModal.classList.remove('active');
        }
    }

    // Setup Event Listeners
    function setupEvents() {
        btnCalculate.addEventListener('click', runCalculation);
        btnReset.addEventListener('click', resetSession);
        if (btnResubmit) {
            btnResubmit.addEventListener('click', resubmitHistory);
        }
        btnExport.addEventListener('click', openExportModal);
        btnHelp.addEventListener('click', openManual);
        if (btnSpreadsheet) {
            btnSpreadsheet.addEventListener('click', openSpreadsheet);
        }
        if (tabSheetManual) {
            tabSheetManual.addEventListener('click', openManual);
        }
        if (btnSheetExport) {
            btnSheetExport.addEventListener('click', openSheetExportModal);
        }

        // Popstate handler for browser Back button
        window.addEventListener('popstate', function (e) {
            if (suppressPopstateCount > 0) {
                suppressPopstateCount--;
                return;
            }

            var targetStep = (e.state && typeof e.state.step === 'number') ? e.state.step : 0;
            if (targetStep < historyStep) {
                while (historyStep > targetStep && historyStack.length > 0) {
                    historyStep--;
                    undoStep();
                }
            }
        });

        // Global Ctrl+Z shortcut when not inside the textarea, spreadsheet, or manual
        document.addEventListener('keydown', function (e) {
            if (spreadsheetController && spreadsheetController.isOpen()) return;
            if (manualController && manualController.isOpen()) return;
            if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z') && !e.shiftKey) {
                if (document.activeElement !== commandsTextarea && historyStack.length > 0) {
                    e.preventDefault();
                    triggerUndo();
                }
            }
        });

        // Enter key handling (Enter = Calculate, Shift+Enter = Newline)
        commandsTextarea.addEventListener('keydown', function (e) {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                runCalculation();
            } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                runCalculation();
            }
        });

        // Close modals on overlay or close button click
        document.querySelectorAll('.modal-close-btn, .modal-close-action').forEach(function (btn) {
            btn.addEventListener('click', function () {
                closeExportModal();
                closeSheetExportModal();
            });
        });

        document.querySelectorAll('.modal-overlay').forEach(function (overlay) {
            overlay.addEventListener('click', function (e) {
                if (e.target === overlay) {
                    closeExportModal();
                    closeSheetExportModal();
                }
            });
        });

        // Spreadsheet Export modal actions
        var btnSheetCopyMd = document.getElementById('btn-sheet-copy-md');
        if (btnSheetCopyMd) {
            btnSheetCopyMd.addEventListener('click', function () {
                if (!lastSheetExportData || !window.Spreadsheet) return;
                var md = window.Spreadsheet.formatExportMarkdown(lastSheetExportData);
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    navigator.clipboard.writeText(md).then(function () {
                        btnSheetCopyMd.textContent = 'Copied!';
                        setTimeout(function () {
                            btnSheetCopyMd.textContent = 'Copy .md';
                        }, 2000);
                    });
                }
            });
        }

        var btnSheetDownloadMd = document.getElementById('btn-sheet-download-md');
        if (btnSheetDownloadMd) {
            btnSheetDownloadMd.addEventListener('click', function () {
                if (!lastSheetExportData || !window.Spreadsheet) return;
                var md = window.Spreadsheet.formatExportMarkdown(lastSheetExportData);
                downloadTextFile('pqcalc_spreadsheet.md', md, 'text/markdown;charset=utf-8');
            });
        }

        var btnSheetDownloadHtml = document.getElementById('btn-sheet-download-html');
        if (btnSheetDownloadHtml) {
            btnSheetDownloadHtml.addEventListener('click', function () {
                if (!lastSheetExportData || !window.Spreadsheet) return;
                var html = window.Spreadsheet.formatExportStandaloneHtml(lastSheetExportData);
                downloadTextFile('pqcalc_spreadsheet.html', html, 'text/html;charset=utf-8');
            });
        }

        var btnSheetPrintPdf = document.getElementById('btn-sheet-print-pdf');
        if (btnSheetPrintPdf) {
            btnSheetPrintPdf.addEventListener('click', function () {
                if (!lastSheetExportData || !window.Spreadsheet || !sheetPrintArea) return;
                sheetPrintArea.innerHTML = window.Spreadsheet.formatExportHtmlTable(lastSheetExportData, renderKatexInline);
                document.body.classList.add('printing-sheet-export');
                var cleanup = function () {
                    document.body.classList.remove('printing-sheet-export');
                    window.removeEventListener('afterprint', cleanup);
                };
                window.addEventListener('afterprint', cleanup);
                window.print();
                setTimeout(cleanup, 1000);
            });
        }

        // Copy LibreTexts button
        var btnCopyLibre = document.getElementById('btn-copy-libre');
        if (btnCopyLibre) {
            btnCopyLibre.addEventListener('click', function () {
                var libreDiv = document.getElementById('export-libretexts');
                if (libreDiv) {
                    navigator.clipboard.writeText(libreDiv.textContent).then(function () {
                        btnCopyLibre.textContent = 'Copied!';
                        setTimeout(function () {
                            btnCopyLibre.textContent = 'Copy LibreTexts';
                        }, 2000);
                    });
                }
            });
        }

        // Print button
        var btnPrintExport = document.getElementById('btn-print-export');
        if (btnPrintExport) {
            btnPrintExport.addEventListener('click', function () {
                window.print();
            });
        }

        // Welcome examples
        document.querySelectorAll('.welcome-try-btn').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var code = this.getAttribute('data-code');
                if (code) {
                    commandsTextarea.value = code;
                    runCalculation();
                }
            });
        });
    }

    // Check URL parameters (?prefill=... or ?switch=...)
    function checkUrlParams() {
        var params = new URLSearchParams(window.location.search);
        if (params.has('prefill')) {
            var prefill = params.get('prefill');
            if (prefill) {
                commandsTextarea.value = prefill;
                runCalculation();
                return true;
            }
        }
        if (params.has('switch')) {
            var switches = params.get('switch').split('*');
            var cmds = switches.map(function (s) {
                return '__' + s + '__ = 1';
            }).join('\n');
            commandsTextarea.value = cmds;
            runCalculation();
            return true;
        }
        return false;
    }

    // Initialize App
    function init() {
        initSelectors();
        initSpreadsheet();
        initManual();
        setupEvents();
        updateSpreadsheetButton();

        try {
            history.replaceState({ step: 0 }, document.title);
        } catch (e) {
            // Ignore if in restricted environment
        }

        var loadedFromUrl = checkUrlParams();
        if (!loadedFromUrl) {
            loadSavedState();
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
