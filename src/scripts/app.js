
import { t } from '../lib/i18n.js';

const LANG = (document.documentElement.dataset.lang || document.documentElement.lang || 'en').slice(0, 2).toLowerCase();

'use strict';
/* ------------------------------------------------------------------ *
 * StyleCheck — a single-file AI style checker.
 * BYOK: an OpenAI-compatible vision endpoint configured in AI settings.
 * Photos are resized on-device, then sent only to that endpoint.
 * ------------------------------------------------------------------ */

const LS_KEY = 'stylecheck-ai';
const LS_WARDROBE = 'stylecheck-ai.wardrobe';
const MAX_LOOKS = 12;
const IMG_MAX = 920;
const THUMB_MAX = 460;

const DEFAULT_CFG = { baseUrl:'', apiKey:'', model:'', temperature:0.3 };

const OCCASIONS = {
  casual:    { bar:'casual', hue:'#7a8f6b' },
  business:  { bar:'business', hue:'#5d6f8f' },
  date:      { bar:'date', hue:'#a24b5c' },
  formal:    { bar:'formal', hue:'#4b3f63' },
  interview: { bar:'interview', hue:'#6b6152' },
  other:     { bar:'other', hue:'#8a8f98' }
};

const CONDITIONS = {
  clear:  { icon:'sun' },
  cloudy: { icon:'cloud' },
  rain:   { icon:'rain' },
  wind:   { icon:'wind' },
  snow:   { icon:'snow' },
  hot:    { icon:'sun' }
};

/**
 * Localized label for an occasion key (falls back to Other).
 * * @param {string} id - OCCASIONS key
 * * @returns {string}
 */
const occLabel = id => OCCASIONS[id] ? t('occ.' + id + '.label') : t('occ.other.label');
/**
 * Localized prompt note for an occasion key.
 * * @param {string} id - OCCASIONS key
 * * @returns {string}
 */
const occNote  = id => OCCASIONS[id] ? t('occ.' + id + '.note') : '';
/**
 * Bar/hue group for an occasion key.
 * * @param {string} id - OCCASIONS key
 * * @returns {string}
 */
const occBar   = id => (OCCASIONS[id] || OCCASIONS.other).bar;
/**
 * Localized label for a weather condition key.
 * * @param {string} id - CONDITIONS key
 * * @returns {string}
 */
const condLabel = id => CONDITIONS[id] ? t('cond.' + id) : t('cond.clear');
const HARMONIES = ['complementary','analogous','clashing'];
/**
 * Localized harmony label; passes through unknown values.
 * * @param {string} h - harmony word
 * * @returns {string}
 */
const harmLabel = h => HARMONIES.includes(h) ? t('harmony.' + h) : h;
const FITS = ['tight','fitted','relaxed','oversized'];
/**
 * Localized fit label; passes through unknown values.
 * * @param {string} f - fit word
 * * @returns {string}
 */
const fitLabel = f => FITS.includes(f) ? t('fit.' + f) : f;
const PRI = ['high','medium','low'];
/**
 * Localized priority label; passes through unknown values.
 * * @param {string} p - priority word
 * * @returns {string}
 */
const priLabel = p => PRI.includes(p) ? t('pri.' + p) : p;

const S = {
  cfg: Object.assign({}, DEFAULT_CFG),
  theme: 'light',
  view: 'check',
  occasion: 'casual',
  occasionCustom: '',
  weather: { temp:null, cond:'clear', place:'' },
  shot: '',
  analysis: null,
  feedback: null,
  savedId: '',
  overlays: { garments:true, palette:true, rating:true },
  compare: { A:'', B:'', result:null, savingSlot:'' },
  wardrobe: [],
  busy: false,
  abort: null,
  scanTimer: 0,
  scanStep: 0
};

/* ------------------------------------------------------------------ *
 * Helpers
 * ------------------------------------------------------------------ */
const $ = (sel, root) => (root || document).querySelector(sel);
const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
/**
 * HTML-escape a value for safe interpolation into markup.
 * * @param {*} s - value to escape
 * * @returns {string} escaped HTML-safe string
 */
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => (
  { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]
));
/**
 * Clamp n into [a,b].
 * * @param {number} n
 * * @returns {number} clamped value
 */
const clamp = (n, a, b) => Math.min(Math.max(n, a), b);
/**
 * Generate a short unique id for wardrobe entries.
 * * @returns {string} id
 */
const uid = () => 'l' + Math.random().toString(36).slice(2, 7) + Date.now().toString(36).slice(-3);

let toastEl;
/**
 * Show a transient toast message.
 */

function toast(msg){
  toastEl.textContent = msg;
  toastEl.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { toastEl.hidden = true; }, 3400);
}

/**
 * Persist settings/theme/occasion/weather to localStorage.
 */

function save(){
  try {
    localStorage.setItem(LS_KEY, JSON.stringify({
      cfg:S.cfg, theme:S.theme, occasion:S.occasion, occasionCustom:S.occasionCustom, weather:S.weather
    }));
  } catch(e){ /* private mode */ }
}

/**
 * Restore persisted settings into state S.
 */

function load(){
  let d = null;
  try { d = JSON.parse(localStorage.getItem(LS_KEY) || 'null'); } catch(e){ d = null; }
  if(d){
    if(d.cfg) S.cfg = Object.assign({}, DEFAULT_CFG, d.cfg);
    if(d.theme === 'dark' || d.theme === 'light') S.theme = d.theme;
    if(d.occasion && OCCASIONS[d.occasion]) S.occasion = d.occasion;
    if(typeof d.occasionCustom === 'string') S.occasionCustom = d.occasionCustom.slice(0, 80);
    if(d.weather && typeof d.weather === 'object'){
      S.weather = {
        temp: isFinite(Number(d.weather.temp)) && d.weather.temp !== null ? Number(d.weather.temp) : null,
        cond: CONDITIONS[d.weather.cond] ? d.weather.cond : 'clear',
        place: String(d.weather.place || '')
      };
    }
  }
  loadWardrobe();
}

/**
 * Load saved looks from localStorage into S.wardrobe.
 */

function loadWardrobe(){
  let list = null;
  try { list = JSON.parse(localStorage.getItem(LS_WARDROBE) || 'null'); } catch(e){ list = null; }
  S.wardrobe = Array.isArray(list) ? list.filter(x => x && x.id && x.img).slice(0, MAX_LOOKS) : [];
}

/**
 * Persist the wardrobe (max MAX_LOOKS entries) to localStorage.
 */

function saveWardrobe(){
  const list = S.wardrobe.slice(0, MAX_LOOKS);
  for(let attempt = 0; attempt < 4; attempt++){
    try {
      localStorage.setItem(LS_WARDROBE, JSON.stringify(list));
      return;
    } catch(e){
      if(list.length <= 1) break;
      list.pop();
    }
  }
  toast(t('wardrobe.full'));
}

/**
 * Apply light/dark theme to <html> and the theme-color meta.
 */

function applyTheme(){
  if(S.theme === 'dark') document.documentElement.setAttribute('data-theme', 'dark');
  else document.documentElement.removeAttribute('data-theme');
  const meta = $('#themeColor');
  if(meta) meta.setAttribute('content', S.theme === 'dark' ? '#121110' : '#f6f1e8');
}

/* ------------------------------------------------------------------ *
 * Photo intake — resized on a canvas, EXIF dropped, JPEG out.
 * ------------------------------------------------------------------ */
/**
 * Load an image file, downscale to max px and return a JPEG data URL.
 * @param file: image File; max: longest side px; quality: JPEG quality
 * @returns Promise<dataURL>
 */

function readImage(file, max, quality){
  return new Promise((resolve, reject) => {
    if(!file) return reject(new Error(t('err.noFile')));
    if(file.type && !/^image\//.test(file.type)) return reject(new Error(t('err.notImage')));
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      } catch(err){
        reject(new Error(t('err.imgProcess')));
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error(t('err.imgRead'))); };
    img.src = url;
  });
}

/**
 * Handle a new main-photo file: read, store data URL, reset results.
 * @param file: image File or null
 * @returns Promise<void>
 */

async function setShot(file){
  try {
    const data = await readImage(file, IMG_MAX, 0.85);
    S.shot = data;
    S.analysis = null;
    S.feedback = null;
    S.savedId = '';
    renderShot();
    renderFeedback();
  } catch(err){
    toast(err.message || t('err.photoUse'));
  }
}

/**
 * Handle a new photo for compare slot A or B.
 * @param slot: 'A'|'B'; file: image File
 * @returns Promise<void>
 */

async function setCompareShot(slot, file){
  try {
    const data = await readImage(file, IMG_MAX, 0.85);
    S.compare[slot] = data;
    S.compare.result = null;
    renderCompare();
  } catch(err){
    toast(err.message || t('err.photoUse'));
  }
}

/* ------------------------------------------------------------------ *
 * Weather — Open-Meteo (no key). Falls back to a manual temperature.
 * ------------------------------------------------------------------ */
/**
 * Map an Open-Meteo WMO weather code to a CONDITIONS key.
 * @param code: WMO numeric code
 * @returns string condition key
 */

function condFromCode(code){
  if(code == null) return 'clear';
  if(code >= 71 && code <= 86) return 'snow';
  if(code >= 51 && code <= 67) return 'rain';
  if(code >= 95) return 'rain';
  if(code === 2 || code === 3 || code === 45 || code === 48) return 'cloudy';
  return 'clear';
}

/**
 * Human label for the current weather, e.g. "22°C, clear in Paris".
 * @returns string (empty when unset)
 */

function currentWeatherLabel(){
  const t = S.weather.temp;
  const cond = CONDITIONS[S.weather.cond] || CONDITIONS.clear;
  if(t === null || t === undefined || t === '') return '';
  return t + '°C, ' + condLabel(S.weather.cond).toLowerCase() + (S.weather.place ? ' ' + t('weather.in') + ' ' + S.weather.place : '');
}

/**
 * Re-render the weather row title/kicker/inputs from state.
 */

function renderWeather(){
  const label = currentWeatherLabel();
  $('#weatherTitle').textContent = label || t('weather.title');
  $('#weatherKicker').textContent = label
    ? t('weather.kickerSet')
    : t('weather.kickerUnset');
  const input = $('#weatherTemp');
  if(document.activeElement !== input) input.value = S.weather.temp === null ? '' : S.weather.temp;
  $('#weatherCond').value = S.weather.cond;
}

/**
 * Geolocate, fetch current weather from Open-Meteo and fill the weather row.
 * @returns Promise<void>
 */

async function fetchWeather(){
  if(!navigator.geolocation){ toast(t('weather.noGeo')); return; }
  const btn = $('#locateBtn');
  btn.disabled = true;
  try {
    const pos = await new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(resolve, reject, { timeout:9000, maximumAge:600000 });
    });
    const lat = pos.coords.latitude.toFixed(3);
    const lon = pos.coords.longitude.toFixed(3);
    const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + lat + '&longitude=' + lon +
      '&current=temperature_2m,weather_code,wind_speed_10m&timezone=auto';
    const res = await fetch(url);
    if(!res.ok) throw new Error(t('weather.unavailable'));
    const data = await res.json();
    const cur = data && data.current;
    if(!cur) throw new Error(t('weather.none'));
    S.weather.temp = Math.round(Number(cur.temperature_2m));
    S.weather.cond = condFromCode(cur.weather_code);
    S.weather.place = '';
    if(Number(cur.wind_speed_10m) > 30 && S.weather.cond === 'clear') S.weather.cond = 'wind';
    if(S.weather.temp >= 30 && S.weather.cond === 'clear') S.weather.cond = 'hot';
    save();
    renderWeather();
    toast(t('weather.set', { v: S.weather.temp + '°C', c: condLabel(S.weather.cond) }));
  } catch(err){
    toast(t('weather.fail'));
  } finally {
    btn.disabled = false;
  }
}

/* ------------------------------------------------------------------ *
 * Views
 * ------------------------------------------------------------------ */
/**
 * Switch between check / compare / wardrobe tabs.
 * @param view: tab key
 */

function setView(view){
  S.view = view;
  ['check','compare','wardrobe'].forEach(v => {
    const el = $('#view' + v.charAt(0).toUpperCase() + v.slice(1));
    if(el) el.hidden = v !== view;
    const tab = $('[data-view="' + v + '"]');
    if(tab) tab.setAttribute('aria-selected', v === view ? 'true' : 'false');
  });
  if(view === 'wardrobe') renderWardrobe();
  if(view === 'compare') renderCompare();
  window.scrollTo({ top:0, behavior:'smooth' });
}

/**
 * Resolve the selected occasion to {label,note,bar,hue}, honouring custom "Other" text.
 * @returns object
 */

function occasionInfo(){
  const id = OCCASIONS[S.occasion] ? S.occasion : 'other';
  const base = OCCASIONS[id];
  if(id === 'other'){
    const c = S.occasionCustom.trim();
    return { label: c || occLabel('other'), note: c ? t('occ.other.customNote') : t('occ.other.note'), bar: base.bar, hue: base.hue };
  }
  return { label: occLabel(id), note: occNote(id), bar: base.bar, hue: base.hue };
}

/**
 * Select an occasion in both grids and re-render.
 * @param name: OCCASIONS key
 */

function setOccasion(name){
  if(!OCCASIONS[name]) return;
  S.occasion = name;
  save();
  renderOccasion();
}

/**
 * Sync occasion buttons, header labels and the custom-occasion input.
 */

function renderOccasion(){
  $$('[data-occasion]').forEach(btn => {
    btn.setAttribute('aria-checked', btn.dataset.occasion === S.occasion ? 'true' : 'false');
  });
  const info = occasionInfo();
  $('#occasionLabel').textContent = info.label;
  $('#cmpOccasionLabel').textContent = info.label;
  const showCustom = S.occasion === 'other';
  ['#occasionCustom', '#cmpOccasionCustom'].forEach(sel => {
    const input = $(sel);
    if(!input) return;
    input.hidden = !showCustom;
    if(document.activeElement !== input) input.value = S.occasionCustom;
  });
}

/* ------------------------------------------------------------------ *
 * Endpoint helpers
 * ------------------------------------------------------------------ */
/**
 * Normalize a user-pasted base URL into a .../chat/completions endpoint.
 * @param raw: configured baseUrl
 * @returns string URL (empty when unset)
 */

function resolveEndpoint(raw){
  let u = String(raw || '').trim().replace(/\s+/g, '');
  if(!u) return '';
  u = u.replace(/\/+$/, '');
  if(/\/chat\/completions$/i.test(u)) return u;
  if(/\/v\d+[a-z0-9]*$/i.test(u)) return u + '/chat/completions';
  return u + '/v1/chat/completions';
}
/**
 * Derive the /models URL from a base URL for the List button.
 * @param base: raw baseUrl
 * @returns string URL
 */

function modelsEndpoint(base){
  return resolveEndpoint(base).replace(/\/chat\/completions$/i, '') + '/models';
}
/**
 * Build JSON + optional Bearer auth headers for API calls.
 * @param cfg: settings record
 * @returns object headers
 */

function authHeaders(cfg){
  const h = { 'Content-Type':'application/json' };
  if(cfg.apiKey && cfg.apiKey.trim()) h.Authorization = 'Bearer ' + cfg.apiKey.trim();
  return h;
}
/**
 * Map an API error to a localized user-facing message.
 * @param err: thrown error (may carry .status)
 * @returns string message
 */

function describeFetchError(err){
  if(err && err.status === 401) return t('err.e401');
  if(err && err.status === 403) return t('err.e403');
  if(err && err.status === 404) return t('err.e404');
  if(err && err.status === 413) return t('err.e413');
  if(err && err.status === 429) return t('err.e429');
  if(err instanceof TypeError) return t('err.reach');
  return (err && err.message) || t('err.generic');
}

/**
 * POST a chat-completions request and return the assistant text.
 * @param messages: OpenAI message array; opts: {cfg,signal,maxTokens}
 * @returns Promise<string> raw reply
 */

async function chat(messages, opts){
  opts = opts || {};
  const cfg = opts.cfg || S.cfg;
  const url = resolveEndpoint(cfg.baseUrl);
  if(!url) throw new Error(t('err.noEndpoint'));
  if(!cfg.model) throw new Error(t('err.noModelPick'));

  let res;
  try {
    res = await fetch(url, {
      method:'POST',
      headers:authHeaders(cfg),
      body:JSON.stringify({
        model: cfg.model,
        messages,
        temperature: Number(cfg.temperature),
        max_tokens: opts.maxTokens || 2200,
        stream: false
      }),
      signal: opts.signal
    });
  } catch(err){
    throw new Error(describeFetchError(err));
  }

  if(!res.ok){
    let detail = '';
    try {
      const txt = await res.text();
      try {
        const j = JSON.parse(txt);
        detail = (j && j.error && (j.error.message || j.error)) || j.message || '';
      } catch(e){ detail = txt; }
    } catch(e){ /* no body */ }
    const err = new Error(t('err.requestFailed', { code: res.status }) + (detail ? ': ' + String(detail).slice(0, 220) : ''));
    err.status = res.status;
    throw err;
  }

  let data;
  try { data = await res.json(); } catch(e){ throw new Error(t('err.noJson')); }
  const msg = data && data.choices && data.choices[0] && data.choices[0].message;
  let content = msg ? msg.content : '';
  if(Array.isArray(content)) content = content.map(c => (c && (c.text || c.content)) || '').join('');
  content = String(content || '');
  if(!content.trim()) throw new Error(t('err.emptyReply'));
  return content;
}

/**
 * Extract and parse a JSON object from a model reply, tolerating fences and trailing commas.
 * @param raw: model reply text
 * @returns object|null
 */

function parseJsonLoose(raw){
  let t = String(raw || '').trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if(fence) t = fence[1].trim();
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if(a >= 0 && b > a) t = t.slice(a, b + 1);
  try { return JSON.parse(t); } catch(e){ /* repair below */ }
  try { return JSON.parse(t.replace(/,\s*([}\]])/g, '$1')); } catch(e){ /* give up */ }
  return null;
}

/* ------------------------------------------------------------------ *
 * Prompt
 * ------------------------------------------------------------------ */
/**
 * Build a short text summary of the learned style profile for prompts.
 * @returns string
 */

function profileSummary(){
  if(S.wardrobe.length < 2) return '';
  const p = buildProfile();
  const bits = [];
  if(p.colors.length) bits.push('usual colours: ' + p.colors.slice(0, 3).map(c => c.color).join(', '));
  if(p.fits.length) bits.push('preferred fits: ' + p.fits.slice(0, 3).map(f => f.name).join(', '));
  if(p.vibes.length) bits.push('recurring vibes: ' + p.vibes.slice(0, 3).map(v => v.name).join(', '));
  if(p.avgRating) bits.push('their average self-saved look scores ' + p.avgRating.toFixed(1) + '/10');
  return bits.length ? bits.join('; ') : '';
}

/**
 * System prompt for single-outfit analysis (JSON contract + judging rules).
 * @returns string
 */

function styleSystemPrompt(){
  return [
    'You are StyleCheck, an experienced stylist analysing one outfit from a photo.',
    'You judge clothing only. You never comment on the person\'s body, weight, size, shape, skin, age, gender, race, attractiveness or identity. If the frame is cropped so the outfit cannot be read, say so in feedback.styleCoherence and keep the rating modest.',
    '',
    'WHAT YOU SEE:',
    '- List each distinct garment: type (shirt, pants, dress, jacket, shoes, accessory), colour, pattern, fit (tight, fitted, relaxed, oversized) and style in 1-3 words.',
    '- Judge colour: name the palette as 3-5 hex values taken from the clothes, classify harmony as complementary, analogous or clashing, and explain the assessment in one or two sentences.',
    '- Judge fit from how the garments sit: shoulder seam, sleeve and hem break, waist suppression, trouser break, shoe bulk.',
    '- Judge occasion match 0-100 against the requested occasion, and name the overall style in a short phrase.',
    '',
    'TONE AND QUALITY:',
    '- Be specific, practical and kind. No flattery padding, no insults, no body talk.',
    '- Every improvement must be something the wearer can act on today (tuck, swap shoes, add a layer, adjust the break, change palette) and must say what to do instead.',
    '- 3 to 4 improvements, ordered by priority. High priority means it visibly weakens the look.',
    '- 3 to 4 positives. Quote what actually works: colour echo, proportion, texture contrast, shoe grounding.',
    '- 3 alternative suggestions: concrete pieces or swaps, not vague advice like "accessorise more".',
    '- overallRating is 1 to 10 with one decimal, anchored to occasion: a clean casual look for a date can be an 8, the same look for a formal event is not.',
    '- Use Celsius and the metric system. Keep each string under 30 words.',
    '',
    'OUTPUT: return ONLY a JSON object, no markdown fences, exactly this shape:',
    '{"analysis":{"garments":[{"type":"shirt","color":"navy","pattern":"solid","fit":"fitted","style":"oxford button-down"}],"colorAnalysis":{"palette":["#1f2a44","#e8e3d8","#6b4a3a"],"harmony":"analogous","assessment":"..."},"overallStyle":"relaxed tailored","occasionMatch":82},"feedback":{"overallRating":7.8,"positives":["..."],"improvements":[{"issue":"...","suggestion":"...","priority":"high"}],"alternativeSuggestions":["..."],"colorAdvice":"...","fitNotes":"...","styleCoherence":"...","weatherNote":"..."}}'
  ].join('\n');
}

/**
 * User prompt for single-outfit analysis (occasion/weather/profile context).
 * @returns string
 */

function styleUserPrompt(){
  const occ = occasionInfo();
  const w = currentWeatherLabel();
  const profile = profileSummary();
  return [
    'OCCASION: ' + occ.label + (occ.note ? ' — ' + occ.note : '') + '.',
    'WEATHER: ' + (w || 'not provided') + '.',
    'WEARER\'S SAVED STYLE PROFILE: ' + (profile || 'nothing saved yet') + '.',
    '',
    'Analyse the outfit in the attached photo for that occasion. Fill weatherNote only when weather is provided; otherwise write one short sentence on what weather this outfit suits.',
    'Return the JSON object only.'
  ].join('\n');
}

/**
 * System prompt for two-outfit comparison.
 * @returns string
 */

function compareSystemPrompt(){
  return [
    'You are StyleCheck, comparing two outfit options for the same occasion.',
    'You judge clothing only: never comment on the person\'s body, weight, size, shape, skin, age, gender, race, attractiveness or identity.',
    'Decide which option better serves the occasion. Be decisive but fair, and explain the deciding factor in one or two sentences.',
    'Scores are 1 to 10 with one decimal and must reflect occasion fit, colour harmony, fit and coherence.',
    'Highlights are 2-3 short notes per option: what each does well or badly. swapTip is one concrete change that would close the gap or improve the winner.',
    'Return ONLY a JSON object, no markdown fences, exactly this shape:',
    '{"winner":"A","reason":"...","aScore":8.2,"bScore":7.1,"aHighlights":["...","..."],"bHighlights":["...","..."],"swapTip":"..."}'
  ].join('\n');
}

/**
 * User prompt for comparison (occasion/weather context).
 * @returns string
 */

function compareUserPrompt(){
  const occ = occasionInfo();
  const w = currentWeatherLabel();
  return [
    'OCCASION: ' + occ.label + (occ.note ? ' — ' + occ.note : '') + '.',
    'WEATHER: ' + (w || 'not provided') + '.',
    '',
    'The first attached photo is OPTION A and the second is OPTION B. Compare them for that occasion and return the JSON object only.'
  ].join('\n');
}

/**
 * Build a user message carrying text plus base64 image parts.
 * @param text: prompt; images: dataURL array
 * @returns object message
 */

function visionMessage(text, images){
  const parts = [{ type:'text', text }];
  images.forEach(url => parts.push({ type:'image_url', image_url:{ url } }));
  return { role:'user', content: parts };
}

/* ------------------------------------------------------------------ *
 * Normalise model output into something safe to render
 * ------------------------------------------------------------------ */
/**
 * Coerce a value to a trimmed string capped at max chars.
 * @param v: any; max: char cap
 * @returns string
 */

function str(v, max){
  return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max || 220);
}
/**
 * Coerce an array-ish value into a clean string list of at most n items.
 * @param v: any; n: cap
 * @returns string[]
 */

function strList(v, n){
  if(!Array.isArray(v)) return [];
  return v.map(x => str(x, 180)).filter(Boolean).slice(0, n);
}
/**
 * Return c if it looks like a hex colour, else empty string.
 * @param c: any
 * @returns string
 */

function safeColor(c){
  const v = String(c || '').trim();
  if(/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(v)) return v;
  if(/^[a-z]{3,20}$/i.test(v)) return v.toLowerCase();
  return '';
}

/**
 * Normalize the model's garment list into a clean array.
 * @param list: raw garments
 * @returns object[]
 */

function normGarments(list){
  if(!Array.isArray(list)) return [];
  const types = { shirt:1, pants:1, dress:1, jacket:1, shoes:1, accessory:1 };
  return list.slice(0, 10).map(g => {
    if(!g || typeof g !== 'object') return null;
    const type = String(g.type || '').toLowerCase();
    const fit = String(g.fit || '').toLowerCase();
    return {
      type: types[type] ? type : 'accessory',
      color: str(g.color, 40) || 'unknown',
      pattern: str(g.pattern, 30) || 'solid',
      fit: /^(tight|fitted|relaxed|oversized)$/.test(fit) ? fit : 'fitted',
      style: str(g.style, 60)
    };
  }).filter(Boolean);
}

/**
 * Normalize raw analysis JSON into the shape the UI expects.
 * @param a: parsed model JSON
 * @returns object
 */

function normAnalysis(a){
  const src = a && typeof a === 'object' ? a : {};
  const ca = src.colorAnalysis && typeof src.colorAnalysis === 'object' ? src.colorAnalysis : {};
  const harmonyRaw = String(ca.harmony || '').toLowerCase();
  const harmony = /complement/.test(harmonyRaw) ? 'complementary'
    : /clash|discord|conflict/.test(harmonyRaw) ? 'clashing'
    : 'analogous';
  const palette = (Array.isArray(ca.palette) ? ca.palette : []).map(safeColor).filter(Boolean).slice(0, 6);
  const match = Number(src.occasionMatch);
  return {
    garments: normGarments(src.garments),
    colorAnalysis: {
      palette,
      harmony,
      assessment: str(ca.assessment, 300)
    },
    overallStyle: str(src.overallStyle, 80),
    occasionMatch: isFinite(match) ? clamp(Math.round(match), 0, 100) : 0
  };
}

/**
 * Normalize raw feedback JSON (scores, lists, notes) for rendering.
 * @param f: parsed model JSON
 * @returns object
 */

function normFeedback(f){
  const src = f && typeof f === 'object' ? f : {};
  const rating = Number(src.overallRating);
  const imps = Array.isArray(src.improvements) ? src.improvements.slice(0, 6).map(i => {
    if(!i || typeof i !== 'object') return null;
    const p = String(i.priority || '').toLowerCase();
    return {
      issue: str(i.issue, 160),
      suggestion: str(i.suggestion, 240),
      priority: /^(high|medium|low)$/.test(p) ? p : 'medium'
    };
  }).filter(i => i && (i.issue || i.suggestion)) : [];
  return {
    overallRating: isFinite(rating) ? clamp(rating, 0, 10) : 0,
    positives: strList(src.positives, 6),
    improvements: imps,
    alternativeSuggestions: strList(src.alternativeSuggestions, 6),
    colorAdvice: str(src.colorAdvice, 400),
    fitNotes: str(src.fitNotes, 400),
    styleCoherence: str(src.styleCoherence, 400),
    weatherNote: str(src.weatherNote, 300)
  };
}

/**
 * Normalize raw comparison JSON into {winner,scores,highlights,swapTip}.
 * @param d: parsed model JSON
 * @returns object
 */

function normCompare(d){
  const src = d && typeof d === 'object' ? d : {};
  const winner = String(src.winner || '').toUpperCase() === 'B' ? 'B' : 'A';
  const a = Number(src.aScore), b = Number(src.bScore);
  return {
    winner,
    reason: str(src.reason, 400),
    aScore: isFinite(a) ? clamp(a, 0, 10) : 0,
    bScore: isFinite(b) ? clamp(b, 0, 10) : 0,
    aHighlights: strList(src.aHighlights, 4),
    bHighlights: strList(src.bHighlights, 4),
    swapTip: str(src.swapTip, 300)
  };
}

/* ------------------------------------------------------------------ *
 * Rendering — single look
 * ------------------------------------------------------------------ */
/**
 * Map an overall rating to a verdict label.
 * @param rating: 0-10
 * @returns string
 */

function verdictWord(rating){
  if(rating >= 9) return t('verdict.excellent');
  if(rating >= 8) return t('verdict.strong');
  if(rating >= 7) return t('verdict.good');
  if(rating >= 6) return t('verdict.decent');
  if(rating >= 5) return t('verdict.tweak');
  return t('verdict.work');
}
/**
 * Map an occasion-match score to a label.
 * @param m: 0-100
 * @returns string
 */

function matchWord(m){
  if(m >= 85) return t('match.nailed');
  if(m >= 70) return t('match.fits');
  if(m >= 50) return t('match.nearly');
  if(m >= 30) return t('match.off');
  return t('match.wrong');
}
/**
 * Resolve a garment colour to a safe swatch colour.
 * @param c: colour string
 * @returns string hex
 */

function chipColor(c){
  const safe = safeColor(c);
  return safe || '#cfc5ae';
}

/**
 * Re-render the photo stage: image, hints, overlay chips.
 */

function renderShot(){
  const stage = $('#stage');
  const has = !!S.shot;
  stage.classList.toggle('hasShot', has);
  if(S.shot){
    const img = $('#shot');
    if(img.getAttribute('src') !== S.shot) img.setAttribute('src', S.shot);
  } else {
    $('#shot').removeAttribute('src');
  }
  $('#replaceBtn').hidden = !has;
  $('#removeShotBtn').hidden = !has;
  $('#stageHint').textContent = has
    ? t('shot.sentOnly')
    : t('shot.formats');
  renderOverlays();
}

/**
 * Hide all photo overlays (garments, palette, rating).
 */

function hideOverlays(){
  $('#overlayBar').hidden = true;
  $('#ratingOverlay').hidden = true;
  $('#ovPalette').hidden = true;
  $('#ovGarments').hidden = true;
}

/**
 * Re-render overlay chips/badges for the current analysis.
 */

function renderOverlays(){
  const a = S.analysis;
  const rating = S.feedback ? S.feedback.overallRating : 0;
  if(!a || !S.shot){
    hideOverlays();
    return;
  }
  $('#overlayBar').hidden = false;

  const showRating = S.overlays.rating && rating > 0;
  $('#ratingOverlay').hidden = !showRating;
  if(showRating) $('#ratingOverlayVal').textContent = rating.toFixed(1);

  const palette = a.colorAnalysis.palette || [];
  const showPalette = S.overlays.palette && palette.length > 0;
  $('#ovPalette').hidden = !showPalette;
  $('#ovPalette').innerHTML = palette.map(c =>
    '<i style="background:' + esc(chipColor(c)) + '" title="' + esc(c) + '"></i>'
  ).join('');

  const gs = a.garments || [];
  const showGarments = S.overlays.garments && gs.length > 0;
  $('#ovGarments').hidden = !showGarments;
  $('#ovGarments').innerHTML = gs.map(g =>
    '<span class="ovGar"><i style="background:' + esc(chipColor(g.color)) + '"></i>' +
    '<span>' + esc(g.type) + ' · ' + esc(g.color) + '</span></span>'
  ).join('');

  $('#ovPalette').style.bottom = showGarments ? '52px' : '10px';

  $$('#overlayBar .ovChip').forEach(chip => {
    chip.setAttribute('aria-pressed', S.overlays[chip.dataset.ov] ? 'true' : 'false');
  });
}

/**
 * Render the feedback card: score ring, verdict, lists, colours, garments, actions.
 */

function renderFeedback(){
  const a = S.analysis;
  const f = S.feedback;
  const has = !!(a && f);
  $('#fbEmpty').hidden = has;
  $('#fbBody').hidden = !has;

  const badge = $('#fbBadge');
  badge.className = 'badge';
  if(S.busy){ badge.textContent = t('fb.analysing'); badge.classList.add('live'); }
  else if(!has){ badge.textContent = t('fb.noAnalysis'); }
  else {
    badge.textContent = f.overallRating.toFixed(1) + '/10';
    badge.classList.add(f.overallRating >= 7 ? 'live' : 'bad');
  }

  if(!has) return;

  const r = clamp(f.overallRating, 0, 10);
  const circ = 263.9;
  $('#ringFill').style.strokeDashoffset = String(circ * (1 - r / 10));
  $('#ratingValue').textContent = r.toFixed(1);
  $('#verdict').textContent = verdictWord(r);
  $('#styleLine').textContent = a.overallStyle || t('fb.piecesAnalysed', { n: a.garments.length });

  $('#occMeterLabel').textContent = t('fb.occMatch', { occ: occasionInfo().label });
  $('#occMeterWord').textContent = matchWord(a.occasionMatch);
  $('#occMeterPct').textContent = a.occasionMatch + '%';
  $('#occFill').style.width = a.occasionMatch + '%';

  $('#posList').innerHTML = f.positives.length
    ? f.positives.map(p => '<li><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4.5 12.5 5 5 10-11"/></svg><span>' + esc(p) + '</span></li>').join('')
    : '<li><span>' + esc(t('fb.noPositives')) + '</span></li>';

  $('#impList').innerHTML = f.improvements.length
    ? f.improvements.map(i =>
      '<div class="imp ' + esc(i.priority) + '">' +
        '<div class="impTop"><span class="pri ' + esc(i.priority) + '">' + esc(priLabel(i.priority)) + '</span><b>' + esc(i.issue) + '</b></div>' +
        '<div class="impFix"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4.5 12.5 5 5 10-11"/></svg><span>' + esc(i.suggestion) + '</span></div>' +
      '</div>'
    ).join('')
    : '<p class="issueEmpty" style="margin:0;font-size:12px;color:var(--muted)">' + esc(t('fb.noImprovements')) + '</p>';

  const ca = a.colorAnalysis;
  $('#colorBox').innerHTML =
    (ca.palette.length ? '<div class="paletteRow">' + ca.palette.map(c =>
      '<span class="sw" style="background:' + esc(chipColor(c)) + '" title="' + esc(c) + '"></span>'
    ).join('') + '</div>' : '') +
    '<div><span class="harmonyTag">' + esc(harmLabel(ca.harmony)) + ' ' + esc(t('fb.harmonyWord')) + '</span></div>' +
    '<p class="colorNote">' + esc(ca.assessment || f.colorAdvice || t('fb.noColorNotes')) + '</p>' +
    (f.colorAdvice && ca.assessment ? '<p class="colorNote" style="margin-top:6px;color:var(--ink)">' + esc(f.colorAdvice) + '</p>' : '');

  $('#fitNotes').textContent = f.fitNotes || '—';
  $('#coherenceNotes').textContent = f.styleCoherence || '—';

  const gs = a.garments || [];
  $('#garmentSection').hidden = !gs.length;
  $('#garmentList').innerHTML = gs.map(g =>
    '<span class="garChip"><i style="background:' + esc(chipColor(g.color)) + '"></i>' +
    '<b>' + esc(g.type) + '</b><span>' + esc(fitLabel(g.fit)) + '</span></span>'
  ).join('');

  $('#altSection').hidden = !f.alternativeSuggestions.length;
  $('#altList').innerHTML = f.alternativeSuggestions.map(x => '<li><span>' + esc(x) + '</span></li>').join('');

  const wLabel = currentWeatherLabel();
  $('#weatherBox').innerHTML = f.weatherNote
    ? (wLabel ? '<b>' + esc(wLabel) + ':</b> ' : '') + esc(f.weatherNote)
    : t('fb.noWeatherNote');

  const saved = !!(S.savedId && S.wardrobe.some(l => l.id === S.savedId));
  $('#saveLookBtn').innerHTML = saved
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4.5 12.5 5 5 10-11"/></svg>' + esc(t('fb.savedToWardrobe'))
    : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7.2-4.6-7.2-9.4A4.1 4.1 0 0 1 12 7.6a4.1 4.1 0 0 1 7.2 3C19.2 15.4 12 20 12 20z"/></svg>' + esc(t('fb.saveToWardrobe'));
}

/* ------------------------------------------------------------------ *
 * Wardrobe + learned profile
 * ------------------------------------------------------------------ */
/**
 * Downscale a dataURL image to a JPEG thumbnail.
 * @param dataUrl: source image; max: px; quality: JPEG q
 * @returns Promise<dataURL>
 */

function thumbsFrom(dataUrl, max, quality){
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => reject(new Error(t('err.photoRead')));
    img.src = dataUrl;
  });
}

/**
 * Derive vibe tags from a look's style string.
 * @param style: style phrase
 * @returns string[]
 */

function vibesFrom(style){
  return String(style || '').toLowerCase()
    .split(/[^a-z]+/)
    .filter(w => w.length > 3 && !/^(with|from|very|more|look|style|outfit|ensemble|casual)$/.test(w))
    .slice(0, 3);
}

/**
 * Aggregate saved looks into the learned style profile.
 * @returns object profile
 */

function buildProfile(){
  const looks = S.wardrobe;
  const out = { looks:looks.length, avgRating:0, colors:[], fits:[], vibes:[], occasion:null, harmony:null, note:'' };
  if(!looks.length) return out;

  let total = 0, rated = 0;
  const colors = {}, fits = {}, vibes = {}, occasions = {}, harmonies = {};
  looks.forEach(l => {
    if(isFinite(l.rating) && l.rating > 0){ total += l.rating; rated++; }
    (l.palette || []).forEach(c => { const k = chipColor(c); if(k) colors[k] = (colors[k] || 0) + 1; });
    (l.fits || []).forEach(f => { fits[f] = (fits[f] || 0) + 1; });
    (l.vibes || []).forEach(v => { vibes[v] = (vibes[v] || 0) + 1; });
    if(l.occasion){
      occasions[l.occasion] = occasions[l.occasion] || { n:0, sum:0 };
      occasions[l.occasion].n++;
      occasions[l.occasion].sum += Number(l.rating) || 0;
    }
    if(l.harmony) harmonies[l.harmony] = (harmonies[l.harmony] || 0) + 1;
  });
  out.avgRating = rated ? total / rated : 0;
  const sortObj = (o) => Object.keys(o).map(k => ({ name:k, count:o[k] })).sort((a, b) => b.count - a.count);
  out.colors = Object.keys(colors).map(k => ({ color:k, count:colors[k] })).sort((a, b) => b.count - a.count).slice(0, 6);
  out.fits = sortObj(fits).slice(0, 4);
  out.vibes = sortObj(vibes).slice(0, 5);
  const best = Object.keys(occasions)
    .map(k => ({ key:k, avg:occasions[k].sum / occasions[k].n, n:occasions[k].n }))
    .sort((a, b) => b.avg - a.avg)[0];
  out.occasion = best ? best.key : null;
  out.harmony = sortObj(harmonies)[0] ? sortObj(harmonies)[0].name : null;

  const bits = [];
  if(out.avgRating >= 8) bits.push(t('profile.avgGood', { v: out.avgRating.toFixed(1) }));
  else if(out.avgRating) bits.push(t('profile.avg', { v: out.avgRating.toFixed(1) }));
  if(out.fits.length) bits.push('You keep returning to ' + out.fits[0].name + ' fits.');
  if(out.colors.length) bits.push(t('profile.topColor', { c: out.colors[0].color }));
  bits.push(t('profile.grows')),
  out.note = bits.join(' ');
  return out;
}

/**
 * Render the style-profile stats and learned tags.
 */

function renderProfile(){
  const p = buildProfile();
  $('#pLooks').textContent = p.looks;
  $('#pRating').textContent = p.avgRating ? p.avgRating.toFixed(1) : '—';
  $('#pOccasion').textContent = p.occasion ? occLabel(p.occasion) : '—';
  $('#pHarmony').textContent = p.harmony ? harmLabel(p.harmony) : '—';
  $('#profileBadge').textContent = p.looks ? (p.looks < 2 ? t('profile.learning') : t('profile.learnedFrom', { n: p.looks })) : t('profile.learning');
  $('#profileBadge').className = 'badge' + (p.looks >= 2 ? ' live' : '');
  $('#profileColors').innerHTML = p.colors.length
    ? p.colors.map(c => '<span class="sw" style="background:' + esc(c.color) + '" title="' + esc(c.color) + ' ×' + c.count + '"></span>').join('') + '<em>' + p.colors.length + ' tones</em>'
    : '<span class="hintLine" style="margin:0">' + esc(t('profile.noPalette')) + '</span>';
  $('#profileFits').innerHTML = p.fits.length
    ? p.fits.map(f => '<span class="tag">' + esc(f.name) + ' · ' + f.count + '</span>').join('')
    : '<span class="hintLine" style="margin:0">' + esc(t('profile.noFits')) + '</span>';
  $('#profileVibes').innerHTML = p.vibes.length
    ? p.vibes.map(v => '<span class="tag">' + esc(v.name) + '</span>').join('')
    : '<span class="hintLine" style="margin:0">' + esc(t('profile.noVibes')) + '</span>';
  $('#profileNote').textContent = p.note || t('profile.saveHint');
}

/**
 * Render the looks grid and empty state.
 */

function renderWardrobe(){
  renderProfile();
  const grid = $('#looksGrid');
  $('#looksEmpty').hidden = S.wardrobe.length > 0;
  grid.innerHTML = S.wardrobe.map(l =>
    '<article class="look">' +
      '<div class="lookImg">' +
        '<img src="' + esc(l.img) + '" alt="' + esc(t('wardrobe.altFor', { occ: OCCASIONS[l.occasion] ? occLabel(l.occasion) : (l.occasion || t('wardrobe.anOccasion')) })) + '" loading="lazy">' +
        '<span class="lookRate">' + (Number(l.rating) || 0).toFixed(1) + '</span>' +
        '<button class="lookDel" type="button" data-del="' + esc(l.id) + '" aria-label="' + esc(t('wardrobe.remove')) + '">✕</button>' +
      '</div>' +
      '<div class="lookMeta">' +
        '<b>' + esc(l.style || (OCCASIONS[l.occasion] ? occLabel(l.occasion) : '') || t('wardrobe.savedLook')) + '</b>' +
        '<span>' + esc(OCCASIONS[l.occasion] ? occLabel(l.occasion) : (l.occasion || 'casual')) + ' · ' + esc(harmLabel(l.harmony) || t('wardrobe.harmony')) + '</span>' +
        '<div class="lookPalette">' + (l.palette || []).slice(0, 5).map(c =>
          '<i style="background:' + esc(chipColor(c)) + '"></i>').join('') + '</div>' +
      '</div>' +
    '</article>'
  ).join('');
}

/**
 * Save the current analysis+photo thumbnail into the wardrobe.
 * @returns Promise<void>
 */

async function saveLook(){
  if(!S.analysis || !S.feedback || !S.shot) return;
  if(S.savedId && S.wardrobe.some(l => l.id === S.savedId)){ toast(t('wardrobe.alreadySaved')); return; }
  try {
    const img = await thumbsFrom(S.shot, THUMB_MAX, 0.7);
    const a = S.analysis;
    const look = {
      id: uid(),
      img,
      occasion: S.occasion,
      rating: S.feedback.overallRating,
      style: a.overallStyle || '',
      harmony: a.colorAnalysis.harmony || '',
      palette: (a.colorAnalysis.palette || []).slice(0, 5),
      fits: Array.from(new Set((a.garments || []).map(g => g.fit))).slice(0, 4),
      vibes: vibesFrom(a.overallStyle),
      savedAt: Date.now()
    };
    S.wardrobe.unshift(look);
    if(S.wardrobe.length > MAX_LOOKS) S.wardrobe = S.wardrobe.slice(0, MAX_LOOKS);
    saveWardrobe();
    S.savedId = look.id;
    renderFeedback();
    renderWardrobe();
    toast(t('wardrobe.savedToast'));
  } catch(err){
    toast(err.message || t('wardrobe.saveFail'));
  }
}

/* ------------------------------------------------------------------ *
 * Running the analysis
 * ------------------------------------------------------------------ */
const SCAN_STEPS = [
  t('scan.step1'),
  t('scan.step2'),
  t('scan.step3'),
  t('scan.step4'),
  t('scan.step5')
];

/**
 * Begin the scanning animation cycle while analysis runs.
 */

function startScan(){
  S.scanStep = 0;
  $('#scanText').textContent = SCAN_STEPS[0];
  clearInterval(S.scanTimer);
  S.scanTimer = setInterval(() => {
    S.scanStep = Math.min(S.scanStep + 1, SCAN_STEPS.length - 1);
    $('#scanText').textContent = SCAN_STEPS[S.scanStep];
  }, 2200);
}
/**
 * Stop the scanning animation.
 */

function stopScan(){ clearInterval(S.scanTimer); }

/**
 * Toggle the analysing overlay and disable photo buttons.
 * @param on: boolean
 */

function setAnalyzing(on){
  S.busy = on;
  $('#analyzing').hidden = !on;
  $('#analyzeBtn').disabled = on;
  $('#cameraBtn').disabled = on;
  $('#uploadBtn').disabled = on;
  if(on) startScan(); else stopScan();
  renderFeedback();
}

/**
 * Show an error message inside the feedback card.
 * @param msg: error text
 */

function showFbError(msg){
  const el = $('#fbError');
  el.textContent = msg;
  el.hidden = false;
}
/**
 * Hide the feedback error line.
 */

function clearFbError(){
  const el = $('#fbError');
  if(el){ el.hidden = true; el.textContent = ''; }
}

/**
 * Run the full outfit analysis: guards, prompt, API call, render.
 * @returns Promise<void>
 */

async function runAnalysis(){
  if(S.busy) return;
  if(!S.shot){ toast(t('err.needPhoto')); return; }
  if(!resolveEndpoint(S.cfg.baseUrl) || !S.cfg.model){ openSettings(); toast(t('err.connectFirst')); return; }

  [['#guideBody', '#guideToggle'], ['#setupBody', '#setupToggle']].forEach(([bodySel, btnSel]) => {
    const body = $(bodySel), btn = $(btnSel);
    if(body && !body.hidden){
      body.hidden = true;
      btn.setAttribute('aria-expanded', 'false');
    }
  });
  clearFbError();
  S.analysis = null;
  S.feedback = null;
  S.savedId = '';
  S.abort = new AbortController();
  setAnalyzing(true);
  hideOverlays();

  try {
    const raw = await chat([
      { role:'system', content: styleSystemPrompt() },
      visionMessage(styleUserPrompt(), [S.shot])
    ], { signal:S.abort.signal, maxTokens:2400 });

    const data = parseJsonLoose(raw);
    if(!data) throw new Error(t('err.badJson'));

    S.analysis = normAnalysis(data.analysis || data);
    S.feedback = normFeedback(data.feedback || data);
    if(!S.feedback.overallRating && data.overallRating) S.feedback.overallRating = clamp(Number(data.overallRating) || 0, 0, 10);
    if(!S.feedback.positives.length && Array.isArray(data.positives)) S.feedback.positives = strList(data.positives, 6);
    if(!S.analysis.garments.length){
      S.feedback.styleCoherence = S.feedback.styleCoherence || t('err.notEnough');
    }
    renderFeedback();
    renderOverlays();
    toast(t('fb.analysedFor', { occ: occasionInfo().label.toLowerCase(), score: S.feedback.overallRating.toFixed(1) }));
  } catch(err){
    S.analysis = null;
    S.feedback = null;
    showFbError(describeFetchError(err));
    renderFeedback();
    hideOverlays();
  } finally {
    setAnalyzing(false);
    S.abort = null;
  }
}

/**
 * Clear the current look, results and feedback card.
 */

function resetLook(){
  S.shot = '';
  S.analysis = null;
  S.feedback = null;
  S.savedId = '';
  clearFbError();
  renderShot();
  renderFeedback();
  $('#stage').scrollIntoView({ block:'center', behavior:'smooth' });
}
/* ------------------------------------------------------------------ *
 * Comparison
 * ------------------------------------------------------------------ */
/**
 * Run the two-outfit comparison: guards, API call, render.
 * @returns Promise<void>
 */

async function runCompare(){
  if(S.busy) return;
  if(!S.compare.A || !S.compare.B){ toast(t('cmp.needTwo')); return; }
  if(!resolveEndpoint(S.cfg.baseUrl) || !S.cfg.model){ openSettings(); toast(t('err.connectFirst')); return; }

  S.busy = true;
  S.compare.result = null;
  $('#compareBtn').disabled = true;
  $('#cmpBadge').textContent = t('cmp.comparing');
  $('#cmpBadge').className = 'badge live';
  const btn = $('#compareBtn');
  const previous = btn.innerHTML;
  btn.innerHTML = esc(t('cmp.comparing'));

  try {
    const raw = await chat([
      { role:'system', content: compareSystemPrompt() },
      visionMessage(compareUserPrompt(), [S.compare.A, S.compare.B])
    ], { maxTokens:1400 });
    const data = parseJsonLoose(raw);
    if(!data) throw new Error(t('err.badJson'));
    S.compare.result = normCompare(data);
    renderCompare();
    toast(t('cmp.better', { opt: S.compare.result.winner }));
  } catch(err){
    toast(describeFetchError(err));
    $('#cmpBadge').textContent = t('cmp.notCompared');
    $('#cmpBadge').className = 'badge';
  } finally {
    S.busy = false;
    btn.disabled = false;
    btn.innerHTML = previous;
  }
}

/**
 * Render compare slots, badge and result card.
 */

function renderCompare(){
  ['A','B'].forEach(slot => {
    const el = $('#slot' + slot);
    const img = $('#shot' + slot);
    const src = S.compare[slot];
    el.classList.toggle('hasShot', !!src);
    if(src) img.setAttribute('src', src);
    else img.removeAttribute('src');
    $('#winner' + slot).hidden = true;
    $('#score' + slot).hidden = true;
  });

  const res = S.compare.result;
  $('#cmpEmpty').hidden = !!res;
  $('#cmpResult').hidden = !res;
  $('#cmpBadge').className = 'badge';
  $('#cmpBadge').textContent = res ? t('cmp.leads', { opt: res.winner }) : t('cmp.notCompared');
  if(res) $('#cmpBadge').classList.add('live');

  $('#compareBtn').disabled = !(S.compare.A && S.compare.B);

  if(!res) return;

  const winnerSlot = res.winner;
  $('#winner' + winnerSlot).hidden = false;
  ['A','B'].forEach(slot => {
    const score = slot === 'A' ? res.aScore : res.bScore;
    const badge = $('#score' + slot);
    badge.hidden = false;
    badge.textContent = score ? score.toFixed(1) : '—';
  });

  $('#cmpWinner').textContent = t('cmp.wins', { opt: winnerSlot });
  $('#cmpReason').textContent = res.reason || t('cmp.defaultReason');
  $('#cmpBarA').style.width = (res.aScore * 10) + '%';
  $('#cmpBarB').style.width = (res.bScore * 10) + '%';
  $('#cmpScoreA').textContent = res.aScore ? res.aScore.toFixed(1) : '0';
  $('#cmpScoreB').textContent = res.bScore ? res.bScore.toFixed(1) : '0';
  $('#cmpHiA').innerHTML = res.aHighlights.length ? res.aHighlights.map(h => '<li>' + esc(h) + '</li>').join('') : '<li>No notes.</li>';
  $('#cmpHiB').innerHTML = res.bHighlights.length ? res.bHighlights.map(h => '<li>' + esc(h) + '</li>').join('') : '<li>No notes.</li>';
  $('#cmpSwap').textContent = res.swapTip || t('cmp.bothWork');
  $('#saveWinnerBtn').textContent = t('cmp.saveOption', { opt: winnerSlot });
}

/**
 * Save the winning compare option into the wardrobe.
 * @returns Promise<void>
 */

async function saveWinner(){
  if(!S.compare.result) return;
  const slot = S.compare.result.winner;
  const src = S.compare[slot];
  if(!src) return;
  try {
    const img = await thumbsFrom(src, THUMB_MAX, 0.7);
    const score = slot === 'A' ? S.compare.result.aScore : S.compare.result.bScore;
    const look = {
      id: uid(),
      img,
      occasion: S.occasion,
      rating: score,
      style: t('wardrobe.cmpPick', { opt: slot }),
      harmony: '',
      palette: [],
      fits: [],
      vibes: [],
      savedAt: Date.now()
    };
    S.wardrobe.unshift(look);
    if(S.wardrobe.length > MAX_LOOKS) S.wardrobe = S.wardrobe.slice(0, MAX_LOOKS);
    saveWardrobe();
    renderWardrobe();
    toast(t('wardrobe.optSaved', { opt: slot }));
  } catch(err){
    toast(err.message || t('wardrobe.saveFail'));
  }
}

/**
 * Swap photos A/B and clear the verdict (order-bias check).
 */

function swapCompare(){
  const a = S.compare.A;
  S.compare.A = S.compare.B;
  S.compare.B = a;
  S.compare.result = null;
  renderCompare();
}

/**
 * Clear both compare slots and the verdict for a fresh pair.
 */

function resetCompare(){
  S.compare.A = '';
  S.compare.B = '';
  S.compare.result = null;
  renderCompare();
  $('#slotA').scrollIntoView({ block:'center', behavior:'smooth' });
}

/* ------------------------------------------------------------------ *
 * Settings
 * ------------------------------------------------------------------ */
/**
 * Populate the settings form from S.cfg.
 */

function fillSettingsForm(){
  $('#cfgUrl').value = S.cfg.baseUrl || '';
  $('#cfgKey').value = S.cfg.apiKey || '';
  $('#cfgModel').value = S.cfg.model || '';
  $('#cfgTemp').value = String(S.cfg.temperature == null ? 0.3 : S.cfg.temperature);
  $('#cfgTempVal').textContent = $('#cfgTemp').value;
  $('#cfgResolved').textContent = resolveEndpoint(S.cfg.baseUrl) || '—';
  setTest('', '');
}
/**
 * Open the AI settings sheet.
 */

function openSettings(){
  fillSettingsForm();
  $('#settingsSheet').hidden = false;
  setTimeout(() => $('#cfgUrl').focus(), 60);
}
/**
 * Close the AI settings sheet.
 */

function closeSettings(){ $('#settingsSheet').hidden = true; }
/**
 * Read the settings form into a cfg object.
 * @returns object cfg
 */

function readSettingsForm(){
  return {
    baseUrl: $('#cfgUrl').value.trim(),
    apiKey: $('#cfgKey').value.trim(),
    model: $('#cfgModel').value.trim(),
    temperature: Number($('#cfgTemp').value)
  };
}
/**
 * Show a test-connection result line.
 * @param msg: text; kind: ok|bad|""
 */

function setTest(msg, kind){
  const el = $('#testResult');
  el.textContent = msg;
  el.className = 'testResult' + (kind ? ' ' + kind : '');
}
/**
 * Update the status pill / connect button from cfg state.
 */

function updateStatus(){
  const pill = $('#statusPill');
  const ready = !!resolveEndpoint(S.cfg.baseUrl) && !!S.cfg.model;
  pill.classList.toggle('on', ready);
  $('#statusPill').hidden = !ready;
  $('#settingsBtn').hidden = !ready;
  $('#connectBtn').hidden = ready;
  $('#statusText').textContent = ready ? S.cfg.model : (S.cfg.baseUrl ? t('status.noModel') : t('status.noEndpoint'));
  pill.title = ready ? t('status.usingTitle', { model: S.cfg.model }) : t('status.openSettings');
}
/**
 * Send a one-word ping to verify endpoint+key+model.
 * @returns Promise<void>
 */

async function testConnection(){
  const cfg = readSettingsForm();
  if(!resolveEndpoint(cfg.baseUrl) || !cfg.model){ setTest(t('settings.needUrlModel'), 'bad'); return; }
  setTest(t('settings.testing', { model: cfg.model }));
  try {
    const out = await chat([{ role:'user', content:'Reply with exactly one word: ready' }], { cfg, maxTokens:12 });
    setTest(t('settings.connected', { reply: String(out).trim().slice(0, 40) }), 'ok');
  } catch(err){
    setTest(describeFetchError(err), 'bad');
  }
}
/**
 * List available models from the endpoint into chips.
 * @returns Promise<void>
 */

async function fetchModels(){
  const cfg = readSettingsForm();
  if(!resolveEndpoint(cfg.baseUrl)){ setTest(t('settings.needUrl'), 'bad'); return; }
  setTest(t('settings.listing'));
  try {
    const res = await fetch(modelsEndpoint(cfg.baseUrl), { headers: authHeaders(cfg) });
    if(!res.ok){ setTest(t('settings.listFail', { code: res.status }), 'bad'); return; }
    const data = await res.json();
    const list = ((data && (data.data || data.models)) || [])
      .map(m => (m && (m.id || m.name)) || '')
      .filter(Boolean)
      .slice(0, 120);
    if(!list.length){ setTest(t('settings.noModels'), 'bad'); return; }
    const box = $('#modelChips');
    box.hidden = false;
    box.innerHTML = list.map(id => '<button type="button" data-model="' + esc(id) + '">' + esc(id) + '</button>').join('');
    setTest(t('settings.modelCount', { n: list.length }), 'ok');
  } catch(err){
    setTest(describeFetchError(err), 'bad');
  }
}

/* ------------------------------------------------------------------ *
 * Wiring
 * ------------------------------------------------------------------ */
/**
 * Open the file picker, optionally targeting a compare slot.
 * @param slot: 'A'|'B'|''
 */

function openPicker(slot){
  S.compare.savingSlot = slot || '';
  const input = $('#uploadInput');
  input.value = '';
  input.click();
}
/**
 * Open the camera capture input.
 */

function openCamera(){
  S.compare.savingSlot = '';
  const input = $('#cameraInput');
  input.value = '';
  input.click();
}

/**
 * Attach drag-drop image handling to an element.
 * @param el: drop target; handler: fn(File)
 */

function wireDrop(el, handler){
  if(!el) return;
  ['dragenter','dragover'].forEach(evt => el.addEventListener(evt, (e) => {
    e.preventDefault();
    el.classList.add('drag');
  }));
  el.addEventListener('dragleave', () => el.classList.remove('drag'));
  el.addEventListener('drop', (e) => {
    e.preventDefault();
    el.classList.remove('drag');
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if(file) handler(file);
  });
}


/* ------------------------------------------------------------------ *
 * Share + contact
 * ------------------------------------------------------------------ */

/**
 * Copy text to the clipboard, falling back to execCommand when the
 * async Clipboard API is unavailable or rejects (non-secure context).
 * @param {string} text - text to copy
 * @returns {Promise<boolean>} true when the copy succeeded
 */
/**
 * Copy text to clipboard with execCommand fallback.
 * @param text: string
 * @returns Promise<boolean>
 */

function copyText(text){
  function legacy(){
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch(e){}
    ta.remove();
    return ok;
  }
  if(navigator.clipboard && navigator.clipboard.writeText){
    return navigator.clipboard.writeText(text).catch(() => legacy());
  }
  return Promise.resolve(legacy());
}

/**
 * Share this page: native share sheet when available, else copy the URL.
 * @param {HTMLElement} [btn] - optional button whose label flashes feedback
 */
/**
 * Share the page via navigator.share or clipboard fallback.
 * @param btn: button to flash feedback on
 * @returns Promise<void>
 */

function sharePage(btn){
  if(navigator.share){
    navigator.share({ title: document.title, url: location.href }).catch(() => {});
    return;
  }
  copyText(location.href).then((ok) => {
    toast(ok ? t('share.copied') : t('share.copyFail'));
  });
}

const contactSheet = $('#contactSheet');
const contactForm = $('#contactForm');
const contactStatus = $('#contactStatus');

/** Open the contact dialog and focus its first field. */
/**
 * Open the contact sheet.
 */

function openContact(){
  if(!contactSheet) return;
  contactStatus.hidden = true;
  contactStatus.textContent = '';
  contactStatus.className = 'cStatus';
  contactSheet.hidden = false;
  const n = $('#cfName');
  if(n) n.focus();
}

/** Hide the contact dialog. */
/**
 * Close the contact sheet.
 */

function closeContact(){ if(contactSheet) contactSheet.hidden = true; }

/**
 * Validate and POST the contact form to the alwaysdata relay.
 * @param {Event} ev - submit event
 */
/**
 * Validate and POST the contact form to the contact endpoint.
 * @param ev: submit event
 * @returns Promise<void>
 */

function submitContact(ev){
  ev.preventDefault();
  const btn = $('#cfSend');
  if(btn.disabled) return;
  const status = (msg, ok) => {
    contactStatus.hidden = false;
    contactStatus.textContent = msg;
    contactStatus.className = 'cStatus ' + (ok ? 'ok' : 'err');
  };
  const name = $('#cfName').value.trim();
  const email = $('#cfEmail').value.trim();
  const message = $('#cfMessage').value.trim();
  if(!name){ status(t('contact.needName'), false); return; }
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){ status(t('contact.needEmail'), false); return; }
  if(message.length < 10){ status(t('contact.tooShort'), false); return; }

  btn.disabled = true;
  const span = btn.querySelector('span');
  const oldLabel = span ? span.textContent : '';
  if(span) span.textContent = t('contact.sending');
  const body = new URLSearchParams({
    name: name,
    email: email,
    message: message,
    /* honeypot: bots fill hidden fields, humans never see this input */
    website: contactForm.querySelector('[name="website"]').value || ''
  });
  fetch('https://jctansg.alwaysdata.net/contact/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
    body: body
  }).then((res) => res.json().catch(() => ({})).then((data) => ({ ok: res.ok && data.ok })))
    .then((r) => {
      if(r.ok){ contactForm.reset(); status(t('contact.sent'), true); }
      else status(t('contact.failed'), false);
    })
    .catch(() => status(t('contact.failed'), false))
    .finally(() => { btn.disabled = false; if(span) span.textContent = oldLabel; });
}

/**
 * Attach all UI event listeners.
 */

function wire(){
  /* views */
  $('#modeTabs').addEventListener('click', (e) => {
    const tab = e.target.closest('[data-view]');
    if(tab) setView(tab.dataset.view);
  });

  /* occasion (both grids) */
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-occasion]');
    if(!btn) return;
    setOccasion(btn.dataset.occasion);
    if(S.compare.result) toast(t('toast.occChanged'));
  });

  /* photos */
  $('#cameraBtn').addEventListener('click', openCamera);
  $('#uploadBtn').addEventListener('click', () => openPicker(''));
  $('#replaceBtn').addEventListener('click', () => openPicker(''));
  $('#removeShotBtn').addEventListener('click', () => {
    S.shot = '';
    S.analysis = null;
    S.feedback = null;
    S.savedId = '';
    clearFbError();
    renderShot();
    renderFeedback();
    hideOverlays();
  });

  $('#cameraInput').addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if(file) setShot(file);
    e.target.value = '';
  });
  $('#uploadInput').addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    const slot = S.compare.savingSlot;
    S.compare.savingSlot = '';
    if(file){
      if(slot) setCompareShot(slot, file);
      else setShot(file);
    }
    e.target.value = '';
  });

  wireDrop($('#stage'), setShot);
  ['A','B'].forEach(slot => {
    const el = $('#slot' + slot);
    el.addEventListener('click', (e) => {
      if(e.target.closest('button')) return;
      openPicker(slot);
    });
    wireDrop(el, (file) => setCompareShot(slot, file));
  });
  $$('[data-add-slot]').forEach(btn => btn.addEventListener('click', (e) => {
    e.stopPropagation();
    openPicker(btn.dataset.addSlot);
  }));

  const accToggle = (btn, body) => {
    const open = body.hidden;
    body.hidden = !open;
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    btn.setAttribute('aria-label', t(open ? 'acc.collapse' : 'acc.expand') + ' ' + t(body.id === 'guideBody' ? 'acc.guide' : 'acc.setup'));
  };
  $('#guideToggle').addEventListener('click', () => accToggle($('#guideToggle'), $('#guideBody')));
  $('#setupToggle').addEventListener('click', () => accToggle($('#setupToggle'), $('#setupBody')));

  /* overlays */
  $('#overlayBar').addEventListener('click', (e) => {
    const chip = e.target.closest('[data-ov]');
    if(!chip) return;
    S.overlays[chip.dataset.ov] = !S.overlays[chip.dataset.ov];
    renderOverlays();
  });

  /* analysis */
  $('#analyzeBtn').addEventListener('click', runAnalysis);
  $('#scanStop').addEventListener('click', () => { if(S.abort) S.abort.abort(); });
  $('#newLookBtn').addEventListener('click', resetLook);
  $('#saveLookBtn').addEventListener('click', saveLook);

  /* custom occasion */
  ['#occasionCustom', '#cmpOccasionCustom'].forEach(sel => {
    const input = $(sel);
    if(!input) return;
    input.addEventListener('input', (e) => {
      S.occasionCustom = e.target.value.slice(0, 80);
      renderOccasion();
      save();
    });
  });

  /* weather */
  $('#locateBtn').addEventListener('click', fetchWeather);
  $('#weatherTemp').addEventListener('change', (e) => {
    const v = e.target.value.trim();
    const n = Number(v);
    S.weather.temp = v === '' || !isFinite(n) ? null : clamp(Math.round(n), -30, 55);
    save();
    renderWeather();
  });
  $('#weatherCond').addEventListener('change', (e) => {
    S.weather.cond = CONDITIONS[e.target.value] ? e.target.value : 'clear';
    save();
    renderWeather();
  });

  /* compare */
  $('#compareBtn').addEventListener('click', runCompare);
  $('#swapPhotosBtn').addEventListener('click', swapCompare);
  $('#compareAgainBtn').addEventListener('click', resetCompare);
  $('#saveWinnerBtn').addEventListener('click', saveWinner);

  /* wardrobe */
  $('#looksGrid').addEventListener('click', (e) => {
    const del = e.target.closest('[data-del]');
    if(!del) return;
    S.wardrobe = S.wardrobe.filter(l => l.id !== del.dataset.del);
    if(S.savedId === del.dataset.del) S.savedId = '';
    saveWardrobe();
    renderWardrobe();
    renderFeedback();
    toast(t('wardrobe.removed'));
  });
  $('#clearWardrobeBtn').addEventListener('click', () => {
    if(!S.wardrobe.length){ toast(t('toast.nothingSaved')); return; }
    if(!confirm(t('wardrobe.clearConfirm'))) return;
    S.wardrobe = [];
    S.savedId = '';
    saveWardrobe();
    renderWardrobe();
    renderFeedback();
    toast(t('wardrobe.cleared'));
  });

  /* theme + settings */
  $('#themeBtn').addEventListener('click', () => {
    S.theme = S.theme === 'dark' ? 'light' : 'dark';
    applyTheme();
    save();
  });
  $('#settingsBtn').addEventListener('click', openSettings);
  $('#statusPill').addEventListener('click', openSettings);
  $$('[data-close-settings]').forEach(el => el.addEventListener('click', closeSettings));
  $('#toggleKey').addEventListener('click', () => {
    const input = $('#cfgKey');
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    $('#toggleKey').textContent = show ? t('settings.hide') : t('settings.show');
  });
  $('#cfgTemp').addEventListener('input', () => { $('#cfgTempVal').textContent = $('#cfgTemp').value; });
  $('#cfgUrl').addEventListener('input', () => { $('#cfgResolved').textContent = resolveEndpoint($('#cfgUrl').value) || '—'; });
  $('#testConn').addEventListener('click', testConnection);
  $('#fetchModels').addEventListener('click', fetchModels);
  $('#modelChips').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-model]');
    if(!btn) return;
    $('#cfgModel').value = btn.dataset.model;
    setTest(t('settings.modelSet', { model: btn.dataset.model }), 'ok');
  });
  $('#settingsForm').addEventListener('submit', (e) => {
    e.preventDefault();
    S.cfg = readSettingsForm();
    save();
    updateStatus();
    closeSettings();
    toast(t('settings.saved'));
  });

  /* share + contact */
  $('#connectBtn').addEventListener('click', openSettings);
  $('#shareBtn').addEventListener('click', () => sharePage($('#shareBtn')));
  $('#footShare').addEventListener('click', () => sharePage($('#footShare')));
  $$('[data-contact-open]').forEach(el => el.addEventListener('click', openContact));
  $$('[data-close-contact]').forEach(el => el.addEventListener('click', closeContact));
  $('#contactForm').addEventListener('submit', submitContact);
  document.addEventListener('keydown', (e) => {
    if(e.key === 'Escape' && contactSheet && !contactSheet.hidden) closeContact();
  });

  /* global */
  document.addEventListener('keydown', (e) => {
    if(e.key === 'Escape' && !$('#settingsSheet').hidden) closeSettings();
  });
  $('#brandHome').addEventListener('click', () => {
    setView('check');
    window.scrollTo({ top:0, behavior:'smooth' });
  });
}

/* ------------------------------------------------------------------ *
 * Chrome (language picker)
 * ------------------------------------------------------------------ */
/**
 * Wire the language-picker dropdown.
 */

function wireChrome(){
  const langSelect = $('#langSelect');
  if(!langSelect) return;
  const langBtn = langSelect.querySelector('.lang-btn');
  const langMenu = langSelect.querySelector('.lang-menu');
  const langItems = Array.from(langMenu.querySelectorAll('li'));
  const langFull = langBtn.querySelector('.lang-full');
  const langCode = langBtn.querySelector('.lang-code');
  const curLang = document.documentElement.dataset.lang || 'en';
  const markLang = () => {
    langItems.forEach(li => {
      const on = li.dataset.lang === curLang;
      li.setAttribute('aria-selected', on ? 'true' : 'false');
      if(on){ langFull.textContent = li.dataset.full; langCode.textContent = li.dataset.code; }
    });
  };
  const closeLang = () => { langMenu.hidden = true; langBtn.setAttribute('aria-expanded', 'false'); };
  markLang();
  langBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = langMenu.hidden;
    langMenu.hidden = !open;
    langBtn.setAttribute('aria-expanded', String(open));
  });
  langItems.forEach(li => li.addEventListener('click', () => { location.href = li.dataset.value; }));
  document.addEventListener('click', (e) => { if(!langSelect.contains(e.target)) closeLang(); });
  document.addEventListener('keydown', (e) => { if(e.key === 'Escape') closeLang(); });
}

/* ------------------------------------------------------------------ *
 * Boot
 * ------------------------------------------------------------------ */
/**
 * Boot: load state, render everything, wire events.
 */

function init(){
  toastEl = $('#toast');
  load();
  applyTheme();
  renderOccasion();
  renderWeather();
  renderShot();
  renderFeedback();
  renderCompare();
  renderWardrobe();
  updateStatus();
  setView('check');
  wireChrome();
  wire();
}

init();

