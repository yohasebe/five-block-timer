'use strict';

// Interface text in each language; every file in js/lang adds one with addLanguage.
// English is complete and fills in any string a language leaves out.
const LANGUAGES = {};
const FALLBACK_LANGUAGE = 'en';
let currentLanguage = FALLBACK_LANGUAGE;

function addLanguage(code, name, strings) {
    LANGUAGES[code] = { name, strings };
}

// The first browser language that has a translation, or English
function detectLanguage() {
    const tags = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || ''];
    for (const tag of tags) {
        const lower = tag.toLowerCase();
        if (lower === 'zh' || lower.startsWith('zh-')) {
            return chineseScript(tag) === 'Hant' ? 'zh-Hant' : 'zh-Hans';
        }
        const match = Object.keys(LANGUAGES).find(code => code.toLowerCase() === lower.split('-')[0]);
        if (match) {
            return match;
        }
    }
    return FALLBACK_LANGUAGE;
}

// Hans or Hant: the script named in the tag, or the one usual in its region (Taiwan, Hong Kong, Macau use Hant)
function chineseScript(tag) {
    try {
        return new Intl.Locale(tag).maximize().script;
    } catch (error) {
        const [, script, region] = tag.match(/^zh(?:-(hans|hant))?(?:-([a-z]{2}))?(?:-|$)/i) || [];
        if (script) {
            return script.toLowerCase() === 'hant' ? 'Hant' : 'Hans';
        }
        return ['tw', 'hk', 'mo'].includes((region || '').toLowerCase()) ? 'Hant' : 'Hans';
    }
}

// The text for key in the current language, with {name} placeholders filled from params
function t(key, params = {}) {
    const strings = LANGUAGES[currentLanguage] ? LANGUAGES[currentLanguage].strings : {};
    const text = strings[key] ?? LANGUAGES[FALLBACK_LANGUAGE].strings[key] ?? key;
    return text.replace(/\{(\w+)\}/g, (match, name) => (name in params ? params[name] : match));
}

// Fills the elements marked with data-i18n (text), data-i18n-tip (tooltip) and data-i18n-aria (accessible name)
function translatePage(root = document) {
    root.querySelectorAll('[data-i18n]').forEach(element => { element.textContent = t(element.dataset.i18n); });
    root.querySelectorAll('[data-i18n-tip]').forEach(element => { element.dataset.tip = t(element.dataset.i18nTip); });
    root.querySelectorAll('[data-i18n-aria]').forEach(element => { element.setAttribute('aria-label', t(element.dataset.i18nAria)); });
}
