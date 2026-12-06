'use strict';

const SECTION_KEYS = ['countdown', 'section-a', 'section-b', 'section-c', 'section-d'];
const STORAGE_KEY = 'five-block-timer';
const STORAGE_VERSION = 1;
const SIDE_LAYOUT_QUERY = window.matchMedia('(min-width: 1100px)');
const NARROW_QUERY = window.matchMedia('(max-width: 768px)');
// Touch phones fold the blocks: narrow, or held sideways with little height
const TOUCH_QUERY = window.matchMedia('(hover: none) and (pointer: coarse)');
const SHORT_LANDSCAPE_QUERY = window.matchMedia('(orientation: landscape) and (max-height: 500px) and (max-width: 1000px)');
// Upright tablets and windows too narrow for the row of cards below the timer list them instead
const UPRIGHT_QUERY = window.matchMedia('(orientation: portrait) and (max-width: 1180px)');
const MAX_DURATION = 23 * 3600 + 59 * 60 + 59;
const TICK_INTERVAL = 100;
const STATUS_DISPLAY = {
    paused: { labelKey: 'statusPaused', color: '#adb8c1' },
    finished: { labelKey: 'statusFinished', color: '#f9dbd9' },
    empty: { labelKey: 'statusEmpty', color: '#c0c0c0' }
};
const SVG_NS = 'http://www.w3.org/2000/svg';

const byId = id => document.getElementById(id);

// Every block, whether in use or removed. Defaults live in the HTML.
const sections = SECTION_KEYS.map(key => {
    const group = document.querySelector(`.setting-group[data-section="${key}"]`);
    return {
        key,
        group,
        enableInput: byId(`enable-${key}`),
        toggleLabel: group.querySelector('.toggle-label'),
        summaryButton: group.querySelector('.block-summary'),
        summaryName: group.querySelector('.summary-name'),
        summaryTime: group.querySelector('.summary-time'),
        summaryBell: group.querySelector('.summary-bell'),
        panel: group.querySelector('.block-panel'),
        dragHandle: group.querySelector('.drag-handle'),
        moveEarlierButton: group.querySelector('.move-earlier'),
        moveLaterButton: group.querySelector('.move-later'),
        removeButton: group.querySelector('.remove-block'),
        labelInput: byId(`${key}-label`),
        defaultNameKey: byId(`${key}-label`).dataset.defaultName,
        timeInput: byId(key),
        stepButtons: group.querySelectorAll('.time-input-button'),
        bellSelect: byId(`bell-${key}`),
        previewButton: group.querySelector('.preview-btn'),
        colorInput: byId(`${key}-color`),
        bells: 0,
        lastValidTime: 0,
        duration: 0,
        name: '',
        color: ''
    };
});
// The block before the program's 00:00; it is switched on and off, never removed or moved
const beforeStart = sections[0];
const programBlocks = sections.slice(1);
const MAX_PROGRAM_BLOCKS = programBlocks.length;
const blockByKey = key => programBlocks.find(block => block.key === key);

// Program blocks in use, in playback order; the others are removed and can be added back
let order = programBlocks.slice();

const timeline = () => [beforeStart, ...order];
const blockName = block => block.labelInput.value.trim() || block.labelInput.defaultValue;
const removedBlocks = () => programBlocks.filter(block => !order.includes(block));
// A name still at its default in any language follows the interface language;
// so does an Ending name saved with the hourglass that once led it
const isDefaultName = (block, name) => Object.values(LANGUAGES).some(language => {
    const defaultName = language.strings[block.defaultNameKey];
    return name.trim() === defaultName || (block.defaultNameKey === 'sectionEnding' && name === `\u231B ${defaultName}`);
});

const mainContent = document.querySelector('.main-content');
const timerContainer = byId('timer-container');
const svgContainer = byId('svg-timer-container');
const progressBar = byId('progress-bar');
const progressTrack = byId('progress-track');
const progressMarkers = byId('progress-markers');
const progressNow = byId('progress-now');
const startButton = byId('start-btn');
const stopButton = byId('stop-btn');
const resumeButton = byId('resume-btn');
const resetButton = byId('reset-btn');
const swapButton = byId('swap-timer-btn');
const toggleSubTimerButton = byId('toggle-sub-timer-btn');
const fullscreenButton = byId('fullscreen-btn');
const programSummary = byId('program-summary');
const mainSettingsGroup = document.querySelector('.main-settings-group');
const addBlockButton = byId('add-block-btn');
const addBlockMenu = byId('add-block-menu');
const undoButton = byId('undo-btn');
const defaultsButton = byId('defaults-btn');
const announcer = byId('announcer');
const layoutButtons = document.querySelectorAll('#layout-switch [data-layout]');

// Timer state: 'idle' | 'running' | 'paused' | 'finished' (counting overtime)
let timerState = 'idle';
let totalTime = 0;
let elapsedMs = 0;
let overtimeMs = 0;
let startedAt = 0;
let lastSecond = 0;
let tickTimer = null;
let showSubTimer = true;
let isSwapped = false;
let progressSegments = [];
let layoutChoice = 'stacked';
let languageChoice = 'auto';
// On touch phones, the one block open for editing (the others show only their summary row)
let openSection = null;
let undoEntry = null;

// ---------- Time formatting and parsing ----------

const pad = n => String(n).padStart(2, '0');

// Seconds to MM:SS, or HH:MM:SS when an hour or longer
function formatTime(seconds) {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    return hours > 0 ? `${pad(hours)}:${pad(minutes)}:${pad(secs)}` : `${pad(minutes)}:${pad(secs)}`;
}

// Seconds to HH:MM:SS
function formatTimeInput(seconds) {
    return `${pad(Math.floor(seconds / 3600))}:${pad(Math.floor((seconds % 3600) / 60))}:${pad(seconds % 60)}`;
}

// HH:MM:SS (full-width digits and "：" or "." as separators also accepted) to seconds, or null
function parseDuration(text) {
    const normalized = text.trim()
        .replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
        .replace(/[：.]/g, ':');
    const match = normalized.match(/^(\d{1,2}):(\d{1,2}):(\d{1,2})$/);
    if (!match) {
        return null;
    }
    const [hours, minutes, seconds] = match.slice(1).map(Number);
    if (hours > 23 || minutes > 59 || seconds > 59) {
        return null;
    }
    return hours * 3600 + minutes * 60 + seconds;
}

// ---------- Settings ----------

function readSettings() {
    sections.forEach(section => {
        const parsed = parseDuration(section.timeInput.value);
        if (parsed !== null) {
            section.lastValidTime = parsed;
        }
        const inUse = section === beforeStart ? section.enableInput.checked : order.includes(section);
        section.duration = inUse ? section.lastValidTime : 0;
        section.name = section.labelInput.value.trim() || section.labelInput.defaultValue;
        section.color = section.colorInput.value;
        section.bells = Number(section.bellSelect.value);
    });
    totalTime = timeline().reduce((sum, section) => sum + section.duration, 0);
}

function onSettingsChanged() {
    readSettings();
    sections.forEach(section => section.group.style.setProperty('--section-color', section.color));
    startButton.disabled = totalTime === 0;
    const program = t('summaryProgram', { time: formatTime(totalTime - beforeStart.duration) });
    programSummary.textContent = beforeStart.duration > 0
        ? `${t('summaryBeforeStart', { time: formatTime(beforeStart.duration) })} + ${program}`
        : program;
    updateSummaries();
    buildProgressBar();
    render();
    saveSettings();
}

// Enables only what can be changed in the current state
function refreshControls() {
    const locked = timerState !== 'idle';
    beforeStart.enableInput.disabled = locked;
    beforeStart.toggleLabel.textContent = t(beforeStart.enableInput.checked ? 'enabled' : 'disabled');
    beforeStart.group.classList.toggle('is-disabled', !beforeStart.enableInput.checked);
    sections.forEach(section => {
        const name = blockName(section);
        section.timeInput.setAttribute('aria-label', t('durationOf', { name }));
        section.bellSelect.setAttribute('aria-label', t('bellOf', { name }));
        section.previewButton.setAttribute('aria-label', t('previewOf', { name }));
        section.colorInput.setAttribute('aria-label', t('colorOf', { name }));
        section.stepButtons.forEach(button => {
            button.setAttribute('aria-label', t(button.dataset.action === 'increment' ? 'increaseOf' : 'decreaseOf', { name }));
        });
    });
    order.forEach((block, index) => {
        const name = blockName(block);
        block.moveEarlierButton.disabled = locked || index === 0;
        block.moveLaterButton.disabled = locked || index === order.length - 1;
        block.removeButton.disabled = locked || order.length === 1;
        block.dragHandle.hidden = locked || order.length === 1;
        block.moveEarlierButton.setAttribute('aria-label', t('moveEarlierOf', { name }));
        block.moveLaterButton.setAttribute('aria-label', t('moveLaterOf', { name }));
        block.removeButton.setAttribute('aria-label', t('removeOf', { name }));
    });
    sections.forEach(section => { section.summaryButton.disabled = locked; });
    addBlockButton.disabled = locked || order.length === MAX_PROGRAM_BLOCKS;
    undoButton.disabled = locked || !undoEntry;
    undoButton.dataset.tip = undoEntry ? t('undoTip', { action: undoEntry.label() }) : t('nothingToUndo');
    defaultsButton.disabled = locked;
    sections.forEach(section => {
        const off = locked || (section === beforeStart && !section.enableInput.checked);
        section.labelInput.disabled = off || section === beforeStart;
        [section.timeInput, section.colorInput, section.bellSelect, ...section.stepButtons]
            .forEach(control => { control.disabled = off; });
        section.previewButton.disabled = off || Number(section.bellSelect.value) === 0;
    });
}

function setTime(section, seconds) {
    clearUndo();
    section.lastValidTime = Math.min(Math.max(seconds, 0), MAX_DURATION);
    section.timeInput.value = formatTimeInput(section.lastValidTime);
    section.timeInput.classList.remove('is-invalid', 'is-partial');
    onSettingsChanged();
}

// Moves the time by one step, snapping to multiples of the step
function stepTime(section, direction, step) {
    const current = section.lastValidTime;
    const next = direction > 0
        ? Math.floor(current / step) * step + step
        : Math.ceil(current / step) * step - step;
    setTime(section, next);
}

let holdTimer = null;

function startHold(section, direction) {
    stopHold();
    stepTime(section, direction, 1);
    let repeats = 0;
    const repeat = () => {
        repeats++;
        const step = repeats > 40 ? 60 : repeats > 15 ? 10 : 1;
        stepTime(section, direction, step);
        holdTimer = setTimeout(repeat, 100);
    };
    holdTimer = setTimeout(repeat, 500);
}

function stopHold() {
    clearTimeout(holdTimer);
    holdTimer = null;
}

// Tab through labels, then times, then colors, then sounds
function setCustomTabOrder() {
    // Folded cards are visited in page order: each summary row, then the open card's fields
    if (document.body.classList.contains('compact-blocks')) {
        sections.forEach(section => {
            ['labelInput', 'timeInput', 'colorInput', 'bellSelect'].forEach(field => section[field].removeAttribute('tabindex'));
        });
        return;
    }
    let tabIndex = 1;
    ['labelInput', 'timeInput', 'colorInput', 'bellSelect'].forEach(field => {
        timeline().forEach(section => { section[field].tabIndex = tabIndex++; });
    });
}

// ---------- Saved settings ----------

function captureSettings() {
    const blockSettings = section => ({
        name: section.labelInput.value,
        time: section.lastValidTime,
        color: section.colorInput.value,
        bells: Number(section.bellSelect.value)
    });
    return {
        beforeStart: { enabled: beforeStart.enableInput.checked, ...blockSettings(beforeStart) },
        blocks: Object.fromEntries(programBlocks.map(block => [block.key, blockSettings(block)])),
        order: order.map(block => block.key)
    };
}

// Applies saved settings, keeping the current value of anything missing or invalid
function applySettings(settings) {
    const applyBlock = (section, saved) => {
        if (!saved || typeof saved !== 'object') {
            return;
        }
        if (typeof saved.name === 'string' && section !== beforeStart) {
            const name = saved.name.slice(0, section.labelInput.maxLength);
            section.labelInput.value = isDefaultName(section, name) ? section.labelInput.defaultValue : name;
        }
        if (Number.isInteger(saved.time) && saved.time >= 0 && saved.time <= MAX_DURATION) {
            section.lastValidTime = saved.time;
            section.timeInput.value = formatTimeInput(saved.time);
            section.timeInput.classList.remove('is-invalid', 'is-partial');
        }
        if (typeof saved.color === 'string' && /^#[0-9a-f]{6}$/i.test(saved.color)) {
            section.colorInput.value = saved.color;
        }
        if (Number.isInteger(saved.bells) && saved.bells >= 0 && saved.bells <= 4) {
            section.bellSelect.value = String(saved.bells);
        }
    };
    if (settings.beforeStart && typeof settings.beforeStart.enabled === 'boolean') {
        beforeStart.enableInput.checked = settings.beforeStart.enabled;
    }
    applyBlock(beforeStart, settings.beforeStart);
    programBlocks.forEach(block => applyBlock(block, settings.blocks && settings.blocks[block.key]));
    if (Array.isArray(settings.order)) {
        const blocks = [...new Set(settings.order)].map(blockByKey).filter(Boolean);
        if (blocks.length > 0) {
            order = blocks;
        }
    }
    placeBlocks();
}

function saveSettings() {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
            version: STORAGE_VERSION,
            settings: captureSettings(),
            layout: layoutChoice,
            language: languageChoice
        }));
    } catch (error) {
        // Storage can be unavailable (private browsing, disabled); the page keeps working without it
    }
}

function loadSavedState() {
    try {
        const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
        if (!saved || saved.version !== STORAGE_VERSION) {
            return;
        }
        if (saved.settings && typeof saved.settings === 'object') {
            applySettings(saved.settings);
        }
        if (['auto', 'side', 'stacked'].includes(saved.layout)) {
            layoutChoice = saved.layout;
        }
        if (saved.language === 'auto' || Object.prototype.hasOwnProperty.call(LANGUAGES, saved.language)) {
            languageChoice = saved.language;
        }
    } catch (error) {
        // Unreadable saved data: start from the defaults
    }
}

// ---------- Blocks: order, add, remove, undo ----------

// Puts the block cards in playback order and hides removed ones
function placeBlocks() {
    order.forEach(block => {
        block.group.hidden = false;
        mainSettingsGroup.appendChild(block.group);
    });
    removedBlocks().forEach(block => {
        block.group.hidden = true;
        mainSettingsGroup.appendChild(block.group);
    });
    refreshFolding();
}

// Cleared first so that a message repeated word for word is still read out
let announceTimer = null;
function announce(message) {
    clearTimeout(announceTimer);
    announcer.textContent = '';
    if (message) {
        announceTimer = setTimeout(() => { announcer.textContent = message; }, 100);
    }
}


// Runs a change to the blocks that Undo can reverse; label gives its name, built when shown so that
// it follows the current language,
// and focusAfterUndo names where focus returns.
// Consecutive changes with the same mergeKey are undone together.
function changeBlocks(label, change, focusAfterUndo, mergeKey) {
    closeAddBlockMenu();
    const before = mergeKey && undoEntry && undoEntry.mergeKey === mergeKey
        ? undoEntry.settings
        : captureSettings();
    change();
    undoEntry = { label, settings: before, focusAfterUndo, mergeKey };
    placeBlocks();
    setCustomTabOrder();
    refreshControls();
    onSettingsChanged();
}

function clearUndo() {
    if (undoEntry) {
        undoEntry = null;
        refreshControls();
    }
}

function undo() {
    if (!undoEntry) {
        return;
    }
    const { label, settings, focusAfterUndo } = undoEntry;
    undoEntry = null;
    applySettings(settings);
    setCustomTabOrder();
    refreshControls();
    onSettingsChanged();
    focusVisible(focusAfterUndo());
    announce(t('announceUndone', { action: label() }));
}

function moveBlock(block, direction) {
    const index = order.indexOf(block);
    const target = index + direction;
    if (target < 0 || target >= order.length) {
        return;
    }
    changeBlocks(() => t('actionMove', { name: blockName(block) }), () => {
        order.splice(index, 1);
        order.splice(target, 0, block);
    }, () => block.labelInput);
    const button = direction < 0 ? block.moveEarlierButton : block.moveLaterButton;
    (button.disabled ? (direction < 0 ? block.moveLaterButton : block.moveEarlierButton) : button).focus();
    announce(t('announceMoved', { name: blockName(block), position: target + 1, count: order.length }));
}

// ---------- Dragging a block by its grip ----------

let cardDrag = null;

const settingsWrapper = document.querySelector('.settings-group-wrapper');
const listAxis = () => (document.body.classList.contains('settings-list') ? 'y' : 'x');

// Layout positions ignore transforms, so cards in motion do not shift the drop point
const cardCentre = (card, axis) => axis === 'y'
    ? card.offsetTop + card.offsetHeight / 2
    : card.offsetLeft + card.offsetWidth / 2;

// How far the list and the page have scrolled; layout positions do not include it
const scrolled = () => ({
    x: settingsWrapper.scrollLeft + window.scrollX,
    y: settingsWrapper.scrollTop + window.scrollY
});

function startCardDrag(event, block) {
    if (timerState !== 'idle' || order.length < 2 || event.button !== 0 || cardDrag || boundaryDrag) {
        return;
    }
    event.preventDefault();
    closeAddBlockMenu();
    const card = block.group;
    try {
        card.setPointerCapture(event.pointerId);
    } catch (error) {
        // Without capture the drag still follows the pointer over the card
    }
    cardDrag = {
        block,
        pointerId: event.pointerId,
        axis: listAxis(),
        startX: event.clientX,
        startY: event.clientY,
        lastX: event.clientX,
        lastY: event.clientY,
        startScroll: scrolled(),
        startLeft: card.offsetLeft,
        startTop: card.offsetTop,
        working: order.slice()
    };
    card.classList.add('is-dragging');
    document.body.classList.add('is-dragging-block');
}

// Moves the other cards to their new places with a short slide
function arrangeCards(next) {
    const dragged = cardDrag.block.group;
    const others = next.filter(block => block !== cardDrag.block);
    const before = new Map(others.map(block => [block, [block.group.offsetLeft, block.group.offsetTop]]));
    // Only the other cards move in the DOM: moving the dragged one would release its pointer capture
    const index = next.indexOf(cardDrag.block);
    next.slice(0, index).forEach(block => mainSettingsGroup.insertBefore(block.group, dragged));
    let previous = dragged;
    next.slice(index + 1).forEach(block => {
        previous.after(block.group);
        previous = block.group;
    });
    removedBlocks().forEach(block => mainSettingsGroup.appendChild(block.group));
    others.forEach(block => {
        const [left, top] = before.get(block);
        const card = block.group;
        const dx = left - card.offsetLeft;
        const dy = top - card.offsetTop;
        if (!dx && !dy) {
            return;
        }
        card.style.transition = 'none';
        card.style.transform = `translate(${dx}px, ${dy}px)`;
        card.getBoundingClientRect();
        card.style.transition = 'transform 0.15s ease';
        card.style.transform = '';
    });
}

function moveCardDrag(event) {
    if (!cardDrag || event.pointerId !== cardDrag.pointerId) {
        return;
    }
    cardDrag.lastX = event.clientX;
    cardDrag.lastY = event.clientY;
    followCardDrag();
}

function followCardDrag() {
    const { block, axis, working, startScroll } = cardDrag;
    // A layout switch mid-drag changes the direction of the list
    if (listAxis() !== axis) {
        endCardDrag(false);
        return;
    }
    const card = block.group;
    const scroll = scrolled();
    const left = cardDrag.startLeft + cardDrag.lastX - cardDrag.startX + scroll.x - startScroll.x;
    const top = cardDrag.startTop + cardDrag.lastY - cardDrag.startY + scroll.y - startScroll.y;
    const centre = axis === 'y' ? top + card.offsetHeight / 2 : left + card.offsetWidth / 2;
    const others = working.filter(other => other !== block);
    let index = others.findIndex(other => centre < cardCentre(other.group, axis));
    if (index === -1) {
        index = others.length;
    }
    const next = others.slice();
    next.splice(index, 0, block);
    if (next.some((other, i) => other !== working[i])) {
        arrangeCards(next);
        cardDrag.working = next;
    }
    card.style.transform = `translate(${left - card.offsetLeft}px, ${top - card.offsetTop}px)`;
}

function endCardDrag(commit) {
    if (!cardDrag) {
        return;
    }
    const { block, working } = cardDrag;
    cardDrag = null;
    document.body.classList.remove('is-dragging-block');
    block.group.classList.remove('is-dragging');
    programBlocks.forEach(other => {
        other.group.style.transition = '';
        other.group.style.transform = '';
    });
    const target = working.indexOf(block);
    if (!commit || target === order.indexOf(block)) {
        placeBlocks();
        return;
    }
    changeBlocks(() => t('actionMove', { name: blockName(block) }), () => {
        order.splice(0, order.length, ...working);
    }, () => block.labelInput);
    announce(t('announceMoved', { name: blockName(block), position: target + 1, count: order.length }));
}

function removeBlock(block) {
    if (order.length === 1) {
        return;
    }
    const index = order.indexOf(block);
    changeBlocks(() => t('actionRemove', { name: blockName(block) }), () => {
        order.splice(index, 1);
        if (openSection === block) {
            openSection = null;
        }
    }, () => block.labelInput);
    const neighbour = order[Math.min(index, order.length - 1)];
    focusVisible(neighbour.removeButton.disabled ? neighbour.labelInput : neighbour.removeButton);
    announce(t('announceRemoved', { name: blockName(block) }));
}

function addBlock(block) {
    if (timerState !== 'idle' || order.includes(block) || order.length >= MAX_PROGRAM_BLOCKS) {
        closeAddBlockMenu();
        return;
    }
    changeBlocks(() => t('actionAdd', { name: blockName(block) }), () => {
        order.push(block);
    }, () => addBlockButton);
    openBlock(block);
    block.labelInput.focus();
    announce(t('announceAdded', { name: blockName(block) }));
}

function restoreDefaults() {
    changeBlocks(() => t('actionRestore'), () => applySettings(DEFAULT_SETTINGS), () => defaultsButton);
    announce(t('announceRestored'));
}

// One removed block is added straight away; with more, a menu lets the user choose
function openAddBlockMenu() {
    const candidates = removedBlocks();
    if (candidates.length === 1) {
        addBlock(candidates[0]);
        return;
    }
    addBlockMenu.replaceChildren(...candidates.map(block => {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'add-block-item';
        item.setAttribute('role', 'menuitem');
        const swatch = document.createElement('span');
        swatch.className = 'add-block-swatch';
        swatch.style.backgroundColor = block.colorInput.value;
        const name = document.createElement('span');
        name.textContent = blockName(block);
        const time = document.createElement('span');
        time.className = 'add-block-time';
        time.textContent = formatTime(block.lastValidTime);
        item.append(swatch, name, time);
        item.addEventListener('click', () => addBlock(block));
        return item;
    }));
    addBlockMenu.hidden = false;
    addBlockButton.setAttribute('aria-expanded', 'true');
    addBlockMenu.querySelector('button').focus();
}

function closeAddBlockMenu() {
    addBlockMenu.hidden = true;
    addBlockButton.setAttribute('aria-expanded', 'false');
}

// ---------- Layout ----------

function applyLayout() {
    const compact = TOUCH_QUERY.matches && (NARROW_QUERY.matches || SHORT_LANDSCAPE_QUERY.matches);
    const side = !NARROW_QUERY.matches && !compact
        && (layoutChoice === 'side' || (layoutChoice === 'auto' && SIDE_LAYOUT_QUERY.matches));
    // Cards and the bar change size, so a drag in progress would drop in the wrong place
    endCardDrag(false);
    cancelBoundaryDrag();
    const wasCompact = document.body.classList.contains('compact-blocks');
    const focused = sections.find(section => section.group.contains(document.activeElement));
    const onSummary = Boolean(focused) && focused.summaryButton === document.activeElement;
    if (compact && !wasCompact) {
        // The card being edited stays open
        openSection = focused && !onSummary ? focused : null;
    }
    document.body.classList.toggle('compact-blocks', compact);
    document.body.classList.toggle('short-landscape', compact && SHORT_LANDSCAPE_QUERY.matches);
    document.body.classList.toggle('layout-side', side);
    document.body.classList.toggle('settings-list', side || compact || NARROW_QUERY.matches || UPRIGHT_QUERY.matches);
    refreshFolding();
    setCustomTabOrder();
    // Leaving the folded list hides the summary rows; focus moves to the same card's first field
    if (!compact && wasCompact && onSummary) {
        const field = focused === beforeStart ? beforeStart.enableInput : focused.labelInput;
        (field.disabled ? [startButton, stopButton, resumeButton, resetButton].find(button => !button.hidden) : field).focus();
    }
    layoutButtons.forEach(button => {
        button.setAttribute('aria-pressed', button.dataset.layout === layoutChoice);
    });
}

// ---------- Folded blocks (touch phones) ----------

// Shows each card's fields only when it is the open one; elsewhere every card is open
function refreshFolding() {
    const compact = document.body.classList.contains('compact-blocks');
    sections.forEach(section => {
        const open = !compact || section === openSection;
        section.panel.hidden = !open;
        section.group.classList.toggle('is-collapsed', !open);
        section.summaryButton.setAttribute('aria-expanded', open);
    });
}

function openBlock(section) {
    if (document.body.classList.contains('compact-blocks') && openSection !== section) {
        openSection = section;
        refreshFolding();
    }
}

function closeBlocks() {
    if (openSection) {
        openSection = null;
        refreshFolding();
    }
}

// Focuses element, or the summary row of its card when the card is folded
function focusVisible(element) {
    const section = sections.find(candidate => candidate.group.contains(element));
    (section && section.panel.hidden ? section.summaryButton : element).focus();
}

// Name, length and bell of each block for its summary row
function updateSummaries() {
    sections.forEach(section => {
        const name = blockName(section);
        const time = section === beforeStart && !section.enableInput.checked
            ? t('disabled')
            : formatTime(section.lastValidTime);
        const bells = Number(section.bellSelect.value);
        section.summaryName.textContent = name;
        section.summaryTime.textContent = time;
        section.summaryBell.firstElementChild.className = `fa-solid ${bells > 0 ? 'fa-bell-concierge' : 'fa-bell-slash'}`;
        section.summaryBell.lastElementChild.textContent = bells > 0 ? bells : '';
        section.summaryButton.setAttribute('aria-label', t('blockSummary', {
            name,
            time,
            bell: t(bells > 0 ? `rings${bells}` : 'bellOff')
        }));
    });
}

sections.forEach(section => {
    section.summaryButton.addEventListener('click', () => {
        if (cardDrag || boundaryDrag) {
            return;
        }
        if (openSection === section) {
            closeBlocks();
        } else {
            openBlock(section);
        }
    });
});

// ---------- Language ----------

const languageSelect = byId('language-select');

languageSelect.replaceChildren(
    new Option('', 'auto'),
    ...Object.entries(LANGUAGES).map(([code, language]) => {
        const option = new Option(language.name, code);
        option.lang = code;
        return option;
    })
);

// Shows the interface in the chosen language, or in the browser's language when the choice is auto
function applyLanguage() {
    currentLanguage = languageChoice === 'auto' ? detectLanguage() : languageChoice;
    document.documentElement.lang = currentLanguage;
    translatePage();
    languageSelect.options[0].textContent = t('languageAuto');
    languageSelect.value = languageChoice;
    // Before start cannot be renamed; the other blocks keep a name the user has changed
    sections.forEach(section => {
        const input = section.labelInput;
        const followsLanguage = section === beforeStart || isDefaultName(section, input.value);
        input.defaultValue = t(section.defaultNameKey);
        if (followsLanguage) {
            input.value = input.defaultValue;
        }
        Array.from(section.bellSelect.options).forEach(option => {
            option.textContent = t(option.value === '0' ? 'bellOff' : `rings${option.value}`);
        });
    });
    updateViewButtons();
    refreshControls();
}

// ---------- Sound ----------

const SOUND_FILES = {
    start: 'beep.mp3',
    1: 'bell-x1.mp3',
    2: 'bell-x2.mp3',
    3: 'bell-x3.mp3',
    4: 'bell-x4.mp3'
};
const soundElements = {};
const soundBuffers = {};
let audioContext = null;

Object.entries(SOUND_FILES).forEach(([key, file]) => {
    const audio = new Audio(`assets/audio/${file}`);
    audio.preload = 'auto';
    soundElements[key] = audio;
});

// Web Audio plays reliably outside user gestures (needed on iOS); it starts on the first gesture.
function unlockAudio() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    // Keys such as Shift or Cmd alone do not count as a gesture; the browser would refuse to start
    if (!AudioContextClass || (navigator.userActivation && !navigator.userActivation.isActive)) {
        return;
    }
    if (!audioContext) {
        audioContext = new AudioContextClass();
        Object.entries(SOUND_FILES).forEach(([key, file]) => {
            fetch(`assets/audio/${file}`)
                .then(response => (response.ok ? response.arrayBuffer() : Promise.reject(response.status)))
                .then(data => audioContext.decodeAudioData(data))
                .then(buffer => { soundBuffers[key] = buffer; })
                .catch(() => {});
        });
    }
    resumeAudio();
}

// Covers 'suspended' and iOS's 'interrupted'
function resumeAudio() {
    if (audioContext && audioContext.state !== 'running' && audioContext.state !== 'closed') {
        audioContext.resume().catch(() => {});
    }
}

// A pen's gesture is only recognized on pointerup
['pointerdown', 'pointerup', 'touchend', 'keydown'].forEach(type => {
    document.addEventListener(type, unlockAudio, { capture: true, passive: true });
});

function playSound(key) {
    const buffer = soundBuffers[key];
    if (buffer) {
        resumeAudio();
        const source = audioContext.createBufferSource();
        source.buffer = buffer;
        source.connect(audioContext.destination);
        source.start();
        return;
    }
    const audio = soundElements[key];
    audio.currentTime = 0;
    audio.play().catch(error => console.warn('Failed to play audio', error));
}

// ---------- Screen wake lock ----------

let wakeLock = null;
let wakeLockPending = false;

const keepsScreenOn = () => timerState === 'running' || timerState === 'finished';

async function updateWakeLock() {
    if (!('wakeLock' in navigator) || wakeLockPending) {
        return;
    }
    if (keepsScreenOn() && !wakeLock && document.visibilityState === 'visible') {
        wakeLockPending = true;
        try {
            const lock = await navigator.wakeLock.request('screen');
            lock.addEventListener('release', () => {
                if (wakeLock === lock) {
                    wakeLock = null;
                }
            });
            wakeLock = lock;
        } catch (error) {
            return;
        } finally {
            wakeLockPending = false;
        }
    }
    // The state may have changed while the request was pending
    if (!keepsScreenOn() && wakeLock) {
        const lock = wakeLock;
        wakeLock = null;
        lock.release().catch(() => {});
    }
}

document.addEventListener('visibilitychange', updateWakeLock);

// ---------- Timer ----------

function sectionAt(seconds) {
    let end = 0;
    for (const section of timeline()) {
        end += section.duration;
        if (seconds < end) {
            return section;
        }
    }
    return null;
}

// Rings the bell of the last section with a bell that ended in (fromSecond, toSecond]
function ringSectionEnds(fromSecond, toSecond) {
    let end = 0;
    let ended = null;
    timeline().forEach(section => {
        end += section.duration;
        if (section.duration > 0 && section.bells > 0 && end > fromSecond && end <= toSecond) {
            ended = section;
        }
    });
    if (ended) {
        playSound(ended.bells);
    }
}

function tick() {
    const now = Date.now();
    if (now - startedAt < elapsedMs + overtimeMs) {
        startedAt = now - (elapsedMs + overtimeMs);
    }
    const runMs = now - startedAt;
    const totalMs = totalTime * 1000;
    if (timerState === 'finished') {
        const previousSecond = Math.floor(overtimeMs / 1000);
        overtimeMs = runMs - totalMs;
        if (Math.floor(overtimeMs / 1000) !== previousSecond) {
            render();
        }
        return;
    }
    elapsedMs = Math.min(runMs, totalMs);
    const second = Math.floor(elapsedMs / 1000);
    if (second === lastSecond) {
        updateProgress();
        return;
    }
    ringSectionEnds(lastSecond, second);
    lastSecond = second;
    if (second >= totalTime) {
        overtimeMs = runMs - totalMs;
        finishTimer();
    } else {
        render();
    }
}

function run() {
    startedAt = Date.now() - elapsedMs;
    clearInterval(tickTimer);
    tickTimer = setInterval(tick, TICK_INTERVAL);
    setState('running');
}

function startTimer() {
    if (totalTime === 0) {
        return;
    }
    elapsedMs = 0;
    overtimeMs = 0;
    lastSecond = 0;
    undoEntry = null;
    playSound('start');
    run();
    announce(t('announceStarted'));
}

function pauseTimer() {
    tick();
    if (timerState !== 'running') {
        return;
    }
    clearInterval(tickTimer);
    setState('paused');
    announce(t('announcePaused'));
}

function resumeTimer() {
    playSound('start');
    run();
    announce(t('announceResumed'));
}

function resetTimer() {
    clearInterval(tickTimer);
    elapsedMs = 0;
    overtimeMs = 0;
    lastSecond = 0;
    setState('idle');
    announce(t('announceReset'));
}

// The tick keeps running to count overtime
function finishTimer() {
    elapsedMs = totalTime * 1000;
    setState('finished');
    announce(t('announceFinished'));
}

function setState(state) {
    timerState = state;
    if (state !== 'idle') {
        stopHold();
        closeAddBlockMenu();
        endCardDrag(false);
        cancelBoundaryDrag();
        closeBlocks();
    }
    startButton.hidden = state !== 'idle';
    stopButton.hidden = state !== 'running';
    resumeButton.hidden = state !== 'paused';
    resetButton.hidden = state !== 'paused' && state !== 'finished';
    progressNow.hidden = state === 'idle';
    progressBar.classList.toggle('is-locked', state !== 'idle');
    refreshControls();
    updateWakeLock();
    render();
}

// Space: start, stop, resume or reset, depending on the state
function primaryAction() {
    switch (timerState) {
        case 'idle': startTimer(); break;
        case 'running': pauseTimer(); break;
        case 'paused': resumeTimer(); break;
        case 'finished': resetTimer(); break;
    }
}

// ---------- Timer display ----------

const svg = document.createElementNS(SVG_NS, 'svg');
const svgTexts = {};
['label', 'main', 'sub'].forEach(role => {
    const text = document.createElementNS(SVG_NS, 'text');
    text.setAttribute('class', `timer-text timer-${role}`);
    text.setAttribute('text-anchor', 'middle');
    text.setAttribute('dominant-baseline', 'central');
    svg.appendChild(text);
    svgTexts[role] = text;
});
svgContainer.appendChild(svg);

// A line is a list of [text, style] parts; style is 'time', 'text' or 'caption'
const timeLine = text => [[text, 'time']];
const textLine = text => [[text, 'text']];
const captionLine = (caption, value, style = 'time') => [[`${caption} `, 'caption'], [value, style]];

function showsProgramTime() {
    return totalTime > 0 && timerState !== 'finished' && Math.floor(elapsedMs / 1000) >= beforeStart.duration;
}

function timerLines(seconds, status) {
    const beforeStartTime = beforeStart.duration;
    if (totalTime === 0) {
        return { label: textLine(status.label), main: timeLine('00:00'), sub: [] };
    }
    if (timerState === 'finished') {
        return {
            label: textLine(status.label),
            main: timeLine(`+${formatTime(Math.floor(overtimeMs / 1000))}`),
            sub: captionLine(t('program'), formatTime(totalTime - beforeStartTime)),
            overtime: true
        };
    }
    if (seconds < beforeStartTime) {
        const next = sectionAt(beforeStartTime);
        return {
            label: textLine(timerState === 'running' ? t('startingIn') : status.label),
            main: timeLine(formatTime(beforeStartTime - seconds)),
            sub: next ? captionLine(t('next'), next.name, 'text') : []
        };
    }
    const elapsed = formatTime(seconds - beforeStartTime);
    const left = formatTime(totalTime - seconds);
    return isSwapped
        ? { label: textLine(status.label), main: timeLine(`-${left}`), sub: captionLine(t('elapsed'), elapsed) }
        : { label: textLine(status.label), main: timeLine(elapsed), sub: captionLine(t('timeLeft'), left) };
}

const FONT_FAMILIES = {
    time: "'Roboto Mono', monospace",
    text: "'Montserrat', sans-serif",
    caption: "'Montserrat', sans-serif"
};

// Places a line of text, shrinking it to fit the measured width
function placeText(element, parts, x, y, fontSize, maxWidth) {
    element.replaceChildren(...parts.map(([content, style]) => {
        const span = document.createElementNS(SVG_NS, 'tspan');
        span.textContent = content;
        span.setAttribute('font-family', FONT_FAMILIES[style]);
        span.setAttribute('class', `part-${style}`);
        return span;
    }));
    element.setAttribute('x', x);
    element.setAttribute('y', y);
    const applySize = size => {
        element.setAttribute('font-size', size);
        element.setAttribute('stroke-width', size * 0.08);
    };
    applySize(fontSize);
    const width = parts.length ? element.getComputedTextLength() : 0;
    if (width > maxWidth) {
        applySize(fontSize * maxWidth / width);
    }
}

function drawTimer(lines) {
    const width = svgContainer.clientWidth;
    const height = svgContainer.clientHeight;
    if (!width || !height) {
        return;
    }
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    const maxWidth = width * 0.9;
    svgTexts.main.classList.toggle('is-overtime', Boolean(lines.overtime));
    svgTexts.label.style.display = showSubTimer ? '' : 'none';
    svgTexts.sub.style.display = showSubTimer ? '' : 'none';
    if (showSubTimer) {
        placeText(svgTexts.label, lines.label, width / 2, height * 0.2, height * 0.13, maxWidth);
        placeText(svgTexts.main, lines.main, width / 2, height * 0.52, height * 0.36, maxWidth);
        placeText(svgTexts.sub, lines.sub, width / 2, height * 0.82, height * 0.13, maxWidth);
    } else {
        placeText(svgTexts.main, lines.main, width / 2, height * 0.5, height * 0.58, maxWidth);
    }
}

function render() {
    const seconds = Math.floor(elapsedMs / 1000);
    let status;
    if (totalTime === 0) {
        status = { label: t(STATUS_DISPLAY.empty.labelKey), color: STATUS_DISPLAY.empty.color };
    } else if (STATUS_DISPLAY[timerState]) {
        status = { label: t(STATUS_DISPLAY[timerState].labelKey), color: STATUS_DISPLAY[timerState].color };
    } else {
        const section = sectionAt(seconds) || order[order.length - 1];
        status = { label: section.name, color: section.color };
    }
    timerContainer.style.backgroundColor = status.color;
    drawTimer(timerLines(seconds, status));
    updateProgress();
}

// ---------- Progress bar ----------

// Draws the bar; during a handle drag, preview gives trial durations on the scale fixed at the drag start
function buildProgressBar(preview = null) {
    const kept = boundaryDrag ? boundaryDrag.handle : null;
    progressTrack.replaceChildren();
    Array.from(progressMarkers.children).forEach(child => {
        if (child !== kept) {
            child.remove();
        }
    });
    progressSegments = [];
    if (totalTime === 0) {
        return;
    }
    const durationOf = section => (preview && preview.durations.has(section) ? preview.durations.get(section) : section.duration);
    const scale = preview ? preview.scale : totalTime;
    const shift = preview ? preview.shift : 0;
    const at = time => `${((time + shift) / scale) * 100}%`;

    let start = 0;
    timeline().forEach(section => {
        const duration = durationOf(section);
        if (duration === 0) {
            return;
        }
        const segment = document.createElement('div');
        segment.className = 'progress-segment';
        segment.style.left = at(start);
        segment.style.width = `${(duration / scale) * 100}%`;
        segment.style.setProperty('--section-color', section.color);
        const fill = document.createElement('div');
        fill.className = 'progress-fill';
        segment.appendChild(fill);
        progressTrack.appendChild(segment);
        progressSegments.push({ section, start, duration, fill });
        start += duration;
    });

    // Each point may carry a handle that changes the blocks on either side of it
    const beforeStartTime = durationOf(beforeStart);
    const mainSections = order.filter(section => durationOf(section) > 0);
    const points = [];
    if (beforeStartTime > 0) {
        points.push({
            time: 0, label: `-${formatTime(beforeStartTime)}`, target: beforeStart, side: 'bottom',
            handle: { id: 'start', left: beforeStart, offset: 0, reverse: true }
        });
    }
    points.push({
        time: beforeStartTime, label: '00:00', target: beforeStart, side: 'top', className: 'prominent',
        handle: beforeStartTime > 0 && mainSections.length > 0
            ? { id: 'before', left: beforeStart, right: mainSections[0], offset: 0 }
            : null
    });
    let end = beforeStartTime;
    let side = 'bottom';
    mainSections.forEach((section, index) => {
        const right = mainSections[index + 1];
        points.push({
            time: end + durationOf(section), label: formatTime(end + durationOf(section) - beforeStartTime), target: section, side,
            className: right ? '' : 'prominent-end',
            handle: { id: section.key, left: section, right, offset: end - beforeStartTime }
        });
        end += durationOf(section);
        side = side === 'top' ? 'bottom' : 'top';
    });

    points.forEach(point => {
        const marker = document.createElement('div');
        marker.className = point.className ? `marker ${point.className}` : 'marker';
        marker.style.left = at(point.time);
        const label = document.createElement('div');
        label.className = `marker-label marker-label-${point.side}`;
        label.textContent = point.label;
        label.addEventListener('click', () => {
            if (!point.target.timeInput.disabled) {
                openBlock(point.target);
                point.target.timeInput.focus();
            }
        });
        marker.appendChild(label);
        progressMarkers.appendChild(marker);
        if (point.handle) {
            placeBoundaryHandle({ ...point.handle, position: at(point.time) }, durationOf);
        }
    });

    resolveLabelOverlaps();
}

// ---------- Boundary handles: drag or use arrow keys to change block lengths ----------
// A handle between two blocks moves time from one to the other; the handles at either end
// of the bar change only the block next to them.

let boundaryDrag = null;

// Snapping step, in seconds, for dragging a boundary
function boundaryStep() {
    const program = totalTime - beforeStart.duration;
    return program <= 120 ? 1 : program <= 600 ? 5 : program <= 3600 ? 15 : 60;
}

function boundaryText(boundary, value) {
    const { left, right } = boundary;
    return right
        ? `${blockName(left)} ${formatTime(value)} · ${blockName(right)} ${formatTime(boundary.sum - value)}`
        : `${blockName(left)} ${formatTime(value)}`;
}

function placeBoundaryHandle(spec, durationOf) {
    let handle = boundaryDrag && boundaryDrag.id === spec.id ? boundaryDrag.handle : null;
    if (!handle) {
        handle = document.createElement('div');
        handle.className = 'boundary-handle';
        handle.tabIndex = 0;
        handle.dataset.id = spec.id;
        handle.setAttribute('role', 'slider');
        const tip = document.createElement('div');
        tip.className = 'boundary-tip';
        handle.appendChild(tip);
        // Both blocks keep at least one second and stay within the longest allowed time
        const sum = spec.right ? spec.left.duration + spec.right.duration : 0;
        const boundary = {
            ...spec,
            handle,
            value: spec.left.duration,
            sum,
            min: spec.right ? Math.max(1, sum - MAX_DURATION) : 1,
            max: spec.right ? Math.min(MAX_DURATION, sum - 1) : MAX_DURATION
        };
        handle.boundary = boundary;
        handle.setAttribute('aria-label', spec.right
            ? t('splitBetween', { left: blockName(spec.left), right: blockName(spec.right) })
            : t('lengthOf', { name: blockName(spec.left) }));
        handle.addEventListener('pointerdown', event => startBoundaryDrag(event, boundary));
        handle.addEventListener('keydown', event => onBoundaryKey(event, boundary));
    }
    const value = durationOf(spec.left);
    const text = boundaryDrag && boundaryDrag.handle === handle
        ? boundaryText(boundaryDrag.boundary, value)
        : boundaryText({ ...spec, sum: spec.right ? spec.left.duration + spec.right.duration : 0 }, value);
    // The handles on the red 00:00 and end markers keep their colour
    handle.classList.toggle('is-anchor', spec.id === 'before' || (!spec.right && !spec.reverse));
    // Near either end of the bar the tip opens inwards so it stays on screen
    const fraction = parseFloat(spec.position) / 100;
    handle.classList.toggle('tip-start', fraction < 0.2);
    handle.classList.toggle('tip-end', fraction > 0.8);
    handle.setAttribute('aria-valuemin', handle.boundary.min);
    handle.setAttribute('aria-valuemax', handle.boundary.max);
    handle.setAttribute('aria-valuenow', value);
    handle.style.left = spec.position;
    handle.firstChild.textContent = text;
    handle.setAttribute('aria-valuetext', text);
    // Moving the dragged handle in the DOM would release its pointer capture
    if (!handle.isConnected) {
        progressMarkers.appendChild(handle);
    }
}

// Trial durations for a value of the handle's own block
function boundaryDurations(boundary, value) {
    const durations = new Map([[boundary.left, value]]);
    if (boundary.right) {
        durations.set(boundary.right, boundary.sum - value);
    }
    return durations;
}

function commitBoundary(boundary, value, mergeKey) {
    const { left, right } = boundary;
    if (timerState !== 'idle') {
        return;
    }
    if (value === left.lastValidTime) {
        buildProgressBar();
        focusBoundary(boundary.id);
        return;
    }
    const durations = boundaryDurations(boundary, value);
    changeBlocks(() => (right
        ? t('actionAdjustTwo', { left: blockName(left), right: blockName(right) })
        : t('actionAdjust', { name: blockName(left) })), () => {
        durations.forEach((seconds, block) => {
            block.lastValidTime = seconds;
            block.timeInput.value = formatTimeInput(seconds);
            block.timeInput.classList.remove('is-invalid', 'is-partial');
        });
    }, () => left.timeInput, mergeKey);
    focusBoundary(boundary.id);
    announce(boundaryText(boundary, value));
}

function startBoundaryDrag(event, boundary) {
    if (timerState !== 'idle' || event.button !== 0 || boundaryDrag || cardDrag) {
        return;
    }
    event.preventDefault();
    try {
        boundary.handle.setPointerCapture(event.pointerId);
    } catch (error) {
        // Without capture the drag still works while the pointer stays on the handle
    }
    boundary.handle.focus();
    boundary.handle.classList.add('is-dragging');
    boundaryDrag = {
        id: boundary.id,
        boundary,
        handle: boundary.handle,
        pointerId: event.pointerId,
        startX: event.clientX,
        scale: totalTime,
        secondsPerPixel: totalTime / progressTrack.clientWidth,
        value: boundary.value
    };
}

function moveBoundaryDrag(event) {
    if (!boundaryDrag || event.pointerId !== boundaryDrag.pointerId) {
        return;
    }
    const { boundary } = boundaryDrag;
    const moved = (event.clientX - boundaryDrag.startX) * boundaryDrag.secondsPerPixel;
    const raw = boundary.value + (boundary.reverse ? -moved : moved);
    // Snap the boundary to a round time; Alt gives single seconds
    const step = event.altKey ? 1 : boundaryStep();
    const snapped = Math.round((boundary.offset + raw) / step) * step - boundary.offset;
    const value = Math.min(Math.max(snapped, boundary.min), boundary.max);
    boundaryDrag.value = value;
    buildProgressBar({
        durations: boundaryDurations(boundary, value),
        scale: boundaryDrag.scale,
        // The handle at the start grows Before start to the left, so the rest of the bar stays put
        shift: boundary.reverse ? boundary.value - value : 0
    });
}

function endBoundaryDrag(event) {
    if (!boundaryDrag || event.pointerId !== boundaryDrag.pointerId) {
        return;
    }
    const { boundary, value, handle } = boundaryDrag;
    handle.classList.remove('is-dragging');
    boundaryDrag = null;
    commitBoundary(boundary, value);
}

function cancelBoundaryDrag() {
    if (!boundaryDrag) {
        return;
    }
    const { id, handle } = boundaryDrag;
    handle.classList.remove('is-dragging');
    boundaryDrag = null;
    buildProgressBar();
    focusBoundary(id);
}

function focusBoundary(id) {
    const handle = progressMarkers.querySelector(`.boundary-handle[data-id="${id}"]`);
    if (handle) {
        handle.focus();
    }
}

// Listened for on the document so a drag still ends when the pointer is released away from the handle
document.addEventListener('pointermove', moveBoundaryDrag);
document.addEventListener('pointerup', endBoundaryDrag);
document.addEventListener('pointercancel', event => {
    if (boundaryDrag && event.pointerId === boundaryDrag.pointerId) {
        cancelBoundaryDrag();
    }
});

function onBoundaryKey(event, boundary) {
    if (event.key === 'Escape') {
        cancelBoundaryDrag();
        return;
    }
    const direction = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key];
    if (!direction || timerState !== 'idle' || boundaryDrag) {
        return;
    }
    event.preventDefault();
    const change = direction * (event.shiftKey ? 60 : 1) * (boundary.reverse ? -1 : 1);
    const value = Math.min(Math.max(boundary.value + change, boundary.min), boundary.max);
    commitBoundary(boundary, value, `boundary:${boundary.id}`);
}

// Hides labels that would overlap a neighbour on the same side; marked start and end labels win
function resolveLabelOverlaps() {
    ['top', 'bottom'].forEach(side => {
        const labels = Array.from(progressMarkers.querySelectorAll(`.marker-label-${side}`));
        // Labels at the ends of the bar move inward rather than past the window's edge
        const limit = document.documentElement.clientWidth - 4;
        labels.forEach(label => {
            label.style.visibility = '';
            label.style.translate = '';
            const rect = label.getBoundingClientRect();
            const shift = rect.left < 4 ? 4 - rect.left : Math.min(limit - rect.right, 0);
            if (shift) {
                label.style.translate = `${shift}px 0`;
            }
        });
        let previous = null;
        labels.forEach(label => {
            const rect = label.getBoundingClientRect();
            if (previous && rect.left < previous.rect.right + 6) {
                const marker = label.parentElement;
                if (marker.classList.contains('prominent') || marker.classList.contains('prominent-end')) {
                    previous.label.style.visibility = 'hidden';
                } else {
                    label.style.visibility = 'hidden';
                    return;
                }
            }
            previous = { label, rect };
        });
    });
}

function updateProgress() {
    const seconds = elapsedMs / 1000;
    progressSegments.forEach(segment => {
        const fraction = Math.min(Math.max((seconds - segment.start) / segment.duration, 0), 1);
        segment.fill.style.width = `${fraction * 100}%`;
    });
    progressNow.style.left = totalTime > 0 ? `${(seconds / totalTime) * 100}%` : '0';
}

// ---------- Fullscreen ----------

const fullscreenSupported = Boolean(document.fullscreenEnabled || document.webkitFullscreenEnabled);
fullscreenButton.hidden = !fullscreenSupported;

function fullscreenElement() {
    return document.fullscreenElement || document.webkitFullscreenElement;
}

function toggleFullscreen() {
    if (!fullscreenSupported) {
        return;
    }
    const request = fullscreenElement()
        ? (document.exitFullscreen || document.webkitExitFullscreen).call(document)
        : (mainContent.requestFullscreen || mainContent.webkitRequestFullscreen).call(mainContent);
    if (request && request.catch) {
        request.catch(error => console.warn('Fullscreen request failed', error));
    }
}

function handleFullscreenChange() {
    const isFullscreen = Boolean(fullscreenElement());
    document.body.classList.toggle('fullscreen-mode', isFullscreen);
    updateViewButtons();
}

// Icons, tooltips and names of the swap, sub-timer and fullscreen buttons for their current state
function updateViewButtons() {
    const isFullscreen = Boolean(fullscreenElement());
    swapButton.setAttribute('aria-pressed', isSwapped);
    swapButton.dataset.tip = t(isSwapped ? 'swapShowElapsed' : 'swapShowLeft');
    swapButton.setAttribute('aria-label', swapButton.dataset.tip);
    toggleSubTimerButton.innerHTML = `<i class="fas fa-${showSubTimer ? 'eye' : 'eye-slash'}"></i>`;
    toggleSubTimerButton.dataset.tip = t(showSubTimer ? 'subTimerHide' : 'subTimerShow');
    toggleSubTimerButton.setAttribute('aria-label', toggleSubTimerButton.dataset.tip);
    fullscreenButton.innerHTML = `<i class="fas fa-${isFullscreen ? 'compress' : 'expand'}"></i>`;
    fullscreenButton.dataset.tip = t(isFullscreen ? 'exitFullscreenTip' : 'fullscreenTip');
    fullscreenButton.setAttribute('aria-label', t(isFullscreen ? 'exitFullscreen' : 'fullscreen'));
}

document.addEventListener('fullscreenchange', handleFullscreenChange);
document.addEventListener('webkitfullscreenchange', handleFullscreenChange);

// ---------- Tooltips ----------
// Shown for elements with data-tip, on mouse hover after a short pause or on keyboard focus

const tooltip = document.createElement('div');
tooltip.className = 'tooltip';
tooltip.setAttribute('role', 'tooltip');
let tipTarget = null;
let tipTimer = null;

function showTip(target, text = target.dataset.tip) {
    clearTimeout(tipTimer);
    if (!target.isConnected || !text) {
        return;
    }
    tipTarget = target;
    // Fullscreen shows only the fullscreen element and what is inside it
    (fullscreenElement() || document.body).appendChild(tooltip);
    tooltip.textContent = text;
    tooltip.classList.add('is-visible');
    const rect = target.getBoundingClientRect();
    const tip = tooltip.getBoundingClientRect();
    const margin = 8;
    const left = Math.min(Math.max(rect.left + rect.width / 2 - tip.width / 2, margin), window.innerWidth - tip.width - margin);
    const above = rect.top - tip.height - margin;
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${above >= margin ? above : rect.bottom + margin}px`;
}

// Shows a short message at the target for a few seconds
function showNote(target, text) {
    showTip(target, text);
    tipTimer = setTimeout(hideTip, 3000);
}

function hideTip() {
    clearTimeout(tipTimer);
    tipTarget = null;
    tooltip.classList.remove('is-visible');
}

document.addEventListener('pointerover', event => {
    if (event.pointerType !== 'mouse' || cardDrag || boundaryDrag) {
        return;
    }
    const target = event.target.closest('[data-tip]');
    if (target === tipTarget) {
        return;
    }
    hideTip();
    if (target) {
        tipTimer = setTimeout(() => showTip(target), 350);
    }
});
document.addEventListener('pointerout', event => {
    const target = event.target.closest('[data-tip]');
    if (target && !target.contains(event.relatedTarget)) {
        hideTip();
    }
});
document.addEventListener('focusin', event => {
    const target = event.target.closest('[data-tip]');
    if (target && target.matches(':focus-visible')) {
        showTip(target);
    }
});
document.addEventListener('focusout', hideTip);
document.addEventListener('pointerdown', hideTip);
document.addEventListener('scroll', hideTip, { capture: true, passive: true });
document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
        hideTip();
    }
});

// ---------- Event listeners ----------

startButton.addEventListener('click', startTimer);
stopButton.addEventListener('click', pauseTimer);
resumeButton.addEventListener('click', resumeTimer);
resetButton.addEventListener('click', resetTimer);
fullscreenButton.addEventListener('click', toggleFullscreen);

swapButton.addEventListener('click', () => {
    isSwapped = !isSwapped;
    updateViewButtons();
    render();
    // Before start and the overtime count look the same either way, so say when the swap shows
    if (!showsProgramTime()) {
        showNote(swapButton, t(isSwapped ? 'swapNoteLeft' : 'swapNoteElapsed'));
    }
});

toggleSubTimerButton.addEventListener('click', () => {
    showSubTimer = !showSubTimer;
    updateViewButtons();
    render();
});

// Redraws everything in the new language; the progress bar is rebuilt, so a focused handle gets its focus back
function changeLanguage() {
    const focusedHandle = document.activeElement && document.activeElement.closest('.boundary-handle');
    hideTip();
    closeAddBlockMenu();
    endCardDrag(false);
    cancelBoundaryDrag();
    announce('');
    applyLanguage();
    onSettingsChanged();
    if (focusedHandle) {
        focusBoundary(focusedHandle.dataset.id);
    }
}

languageSelect.addEventListener('change', () => {
    languageChoice = languageSelect.value;
    changeLanguage();
});

// A change in the browser's languages shows when the choice is auto
window.addEventListener('languagechange', () => {
    if (languageChoice === 'auto') {
        changeLanguage();
    }
});

beforeStart.enableInput.addEventListener('change', () => {
    refreshControls();
    onSettingsChanged();
});

programBlocks.forEach(block => {
    block.moveEarlierButton.addEventListener('click', () => moveBlock(block, -1));
    block.moveLaterButton.addEventListener('click', () => moveBlock(block, 1));
    block.removeButton.addEventListener('click', () => removeBlock(block));
    block.dragHandle.addEventListener('pointerdown', event => startCardDrag(event, block));
});

// Listened for on the document so a drag still ends when the pointer is released away from the card
document.addEventListener('pointermove', moveCardDrag);
document.addEventListener('pointerup', event => {
    if (cardDrag && event.pointerId === cardDrag.pointerId) {
        endCardDrag(true);
    }
});
document.addEventListener('pointercancel', event => {
    if (cardDrag && event.pointerId === cardDrag.pointerId) {
        endCardDrag(false);
    }
});
document.addEventListener('scroll', () => {
    if (cardDrag) {
        followCardDrag();
    }
}, { capture: true, passive: true });

document.addEventListener('keydown', event => {
    if (cardDrag && event.key === 'Escape') {
        endCardDrag(false);
    }
});

addBlockButton.addEventListener('click', () => {
    if (addBlockMenu.hidden) {
        openAddBlockMenu();
    } else {
        closeAddBlockMenu();
    }
});
addBlockMenu.addEventListener('keydown', event => {
    const items = Array.from(addBlockMenu.querySelectorAll('button'));
    const index = items.indexOf(document.activeElement);
    if (event.key === 'Escape') {
        closeAddBlockMenu();
        addBlockButton.focus();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        items[(index + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus();
    }
});
document.addEventListener('pointerdown', event => {
    if (!addBlockMenu.hidden && !event.target.closest('.add-block')) {
        closeAddBlockMenu();
    }
});
document.querySelector('.add-block').addEventListener('focusout', event => {
    if (!event.currentTarget.contains(event.relatedTarget)) {
        closeAddBlockMenu();
    }
});
undoButton.addEventListener('click', undo);
defaultsButton.addEventListener('click', restoreDefaults);

// Editing a value ends the chance to undo the last block change
byId('settings').addEventListener('change', clearUndo);

layoutButtons.forEach(button => {
    button.addEventListener('click', () => {
        layoutChoice = button.dataset.layout;
        applyLayout();
        saveSettings();
    });
});
[SIDE_LAYOUT_QUERY, NARROW_QUERY, TOUCH_QUERY, SHORT_LANDSCAPE_QUERY, UPRIGHT_QUERY].forEach(query => {
    query.addEventListener('change', applyLayout);
});

sections.forEach(section => {
    section.labelInput.addEventListener('input', () => {
        refreshControls();
        onSettingsChanged();
    });
    section.colorInput.addEventListener('input', onSettingsChanged);

    const { timeInput } = section;
    timeInput.addEventListener('input', () => {
        timeInput.classList.toggle('is-invalid', parseDuration(timeInput.value) === null);
        // The h/m/s marks line up only under a full HH:MM:SS
        timeInput.classList.toggle('is-partial', !/^\d\d:\d\d:\d\d$/.test(timeInput.value.trim()));
        onSettingsChanged();
    });
    timeInput.addEventListener('change', () => setTime(section, parseDuration(timeInput.value) ?? section.lastValidTime));
    timeInput.addEventListener('keydown', event => {
        if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
            event.preventDefault();
            const direction = event.key === 'ArrowUp' ? 1 : -1;
            setTime(section, section.lastValidTime + direction * (event.shiftKey ? 60 : 1));
        } else if (event.key === 'Enter') {
            timeInput.blur();
        }
    });

    section.stepButtons.forEach(button => {
        const direction = button.dataset.action === 'increment' ? 1 : -1;
        button.addEventListener('pointerdown', event => {
            if (button.disabled || event.button !== 0) {
                return;
            }
            event.preventDefault();
            startHold(section, direction);
        });
        ['pointerup', 'pointerleave', 'pointercancel'].forEach(type => button.addEventListener(type, stopHold));
    });

    section.bellSelect.addEventListener('change', () => {
        refreshControls();
        onSettingsChanged();
    });
    section.previewButton.addEventListener('click', () => {
        if (section.bells > 0) {
            playSound(section.bells);
        }
    });
});

window.addEventListener('blur', stopHold);

// Settings, layout and language controls and links keep their own Space and Enter behaviour
function keepsOwnKeys(element) {
    return element instanceof Element && Boolean(element.closest('#settings, #header-controls, a'));
}

document.addEventListener('keydown', event => {
    if (keepsOwnKeys(event.target) || event.metaKey || event.ctrlKey || event.altKey) {
        return;
    }
    if (event.code === 'Space') {
        event.preventDefault();
        if (!event.repeat) {
            primaryAction();
        }
    } else if (event.code === 'Enter' || event.code === 'NumpadEnter') {
        event.preventDefault();
        if (!event.repeat) {
            toggleFullscreen();
        }
    }
});

// Keeps a focused timer button from also reacting to the Space key
document.addEventListener('keyup', event => {
    if (event.code === 'Space' && !keepsOwnKeys(event.target)) {
        event.preventDefault();
    }
});

new ResizeObserver(render).observe(svgContainer);
new ResizeObserver(resolveLabelOverlaps).observe(progressBar);
document.fonts.addEventListener('loadingdone', () => {
    render();
    resolveLabelOverlaps();
});

// ---------- Initialize ----------

sections.forEach(section => {
    section.lastValidTime = parseDuration(section.timeInput.value) ?? 0;
    section.timeInput.value = formatTimeInput(section.lastValidTime);
});
const DEFAULT_SETTINGS = captureSettings();
loadSavedState();
applyLanguage();
applyLayout();
setCustomTabOrder();
onSettingsChanged();
setState('idle');
