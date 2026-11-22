import * as pdfjs from './vendor/pdf.min.mjs';
import { itemsToLines, parseOrder, formatDate, buildSubject, gmailUrl } from './parse.js';
import { BODIES } from './bodies.js';

pdfjs.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.min.mjs', import.meta.url).href;

const PAGES_TO_READ = 2;
const LANG_KEY = 'lightimage.lang';
const PRODUCERS_KEY = 'lightimage.mail.producers';

const STRINGS = {
  es: {
    dropOrder: 'Suelta aquí la orden de rodaje (PDF) o haz clic', dropOverlay: 'Suelta el PDF',
    project: 'Proyecto', producer: 'Productora', date: 'Fecha', subject: 'Asunto', body: 'Mensaje',
    nextBody: 'Otra versión', openGmail: 'Abrir borrador en Gmail', signOut: 'Salir',
    errNotPdf: 'Ese archivo no es un PDF.', errRead: 'No se ha podido leer el PDF.',
  },
  en: {
    dropOrder: 'Drop the call sheet (PDF) here or click', dropOverlay: 'Drop the PDF',
    project: 'Project', producer: 'Production company', date: 'Date', subject: 'Subject', body: 'Message',
    nextBody: 'Another version', openGmail: 'Open draft in Gmail', signOut: 'Sign out',
    errNotPdf: 'That file is not a PDF.', errRead: 'The PDF could not be read.',
  },
};

let lang = 'es';
let bodyIndex = Math.floor(Math.random() * BODIES.length);
let fileName = '';
const $ = id => document.getElementById(id);
const t = key => STRINGS[lang][key];

// Producer remembered per project (this browser only), so day 2 fills itself.
function loadProducers() {
  try { return JSON.parse(localStorage.getItem(PRODUCERS_KEY)) || {}; } catch { return {}; }
}
function rememberProducer(project, producer) {
  if (!project || !producer) return;
  try { localStorage.setItem(PRODUCERS_KEY, JSON.stringify({ ...loadProducers(), [project]: producer })); } catch {}
}

function refreshSubject() {
  $('subject').value = buildSubject({ project: $('project').value.trim(), producer: $('producer').value.trim(), dateText: $('date').value.trim() });
  refreshLink();
}
function refreshLink() {
  const subject = $('subject').value.trim();
  const link = $('openGmail');
  link.href = gmailUrl({ subject, body: $('body').value });
  link.setAttribute('aria-disabled', String(!subject));
}

async function readLines(file) {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
  const pages = Math.min(doc.numPages, PAGES_TO_READ);
  const lines = [];
  for (let i = 1; i <= pages; i++) {
    const content = await (await doc.getPage(i)).getTextContent();
    lines.push(...itemsToLines(content.items));
  }
  await doc.destroy();
  return lines;
}

async function handleFile(file) {
  $('error').textContent = '';
  if (!file) return;
  if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') { $('error').textContent = t('errNotPdf'); return; }
  try {
    const order = parseOrder(await readLines(file), file.name);
    fileName = file.name;
    $('project').value = order.project;
    $('producer').value = order.producer || loadProducers()[order.project] || '';
    $('date').value = formatDate(order.date);
    refreshSubject();
    renderDrop();
  } catch (err) {
    console.error('Mail: PDF read failed', err);
    $('error').textContent = t('errRead');
  }
}

function renderDrop() {
  $('dropText').textContent = fileName || t('dropOrder');
  $('drop').classList.toggle('loaded', Boolean(fileName));
}

function applyLang() {
  document.documentElement.lang = lang;
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-aria]').forEach(el => el.setAttribute('aria-label', t(el.dataset.i18nAria)));
  document.querySelectorAll('[data-i18n-title]').forEach(el => { el.title = t(el.dataset.i18nTitle); });
  document.querySelectorAll('.lang button').forEach(b => b.setAttribute('aria-pressed', b.dataset.lang === lang));
  renderDrop();
}

// Events
$('drop').addEventListener('click', () => $('fileInput').click());
$('fileInput').addEventListener('change', e => { handleFile(e.target.files[0]); e.target.value = ''; });
['project', 'producer', 'date'].forEach(id => $(id).addEventListener('input', refreshSubject));
$('subject').addEventListener('input', refreshLink);
$('body').addEventListener('input', refreshLink);
$('nextBody').addEventListener('click', () => {
  bodyIndex = (bodyIndex + 1) % BODIES.length;
  $('body').value = BODIES[bodyIndex];
  refreshLink();
});
$('openGmail').addEventListener('click', () => rememberProducer($('project').value.trim(), $('producer').value.trim()));

let dragDepth = 0;
window.addEventListener('dragenter', e => { e.preventDefault(); dragDepth++; $('dropOverlay').hidden = false; });
window.addEventListener('dragleave', () => { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) $('dropOverlay').hidden = true; });
window.addEventListener('dragover', e => e.preventDefault());
window.addEventListener('drop', e => {
  e.preventDefault(); dragDepth = 0; $('dropOverlay').hidden = true;
  handleFile(e.dataTransfer.files[0]);
});

document.querySelectorAll('.lang button').forEach(b => b.addEventListener('click', () => {
  lang = b.dataset.lang;
  try { localStorage.setItem(LANG_KEY, lang); } catch {}
  applyLang();
}));

try { const saved = localStorage.getItem(LANG_KEY); if (saved in STRINGS) lang = saved; } catch {}
$('body').value = BODIES[bodyIndex];
applyLang();
refreshSubject();
