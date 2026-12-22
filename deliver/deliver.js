// Deliver: shows one tool at a time. Each tool (framelines/, compressor/) keeps its own
// state, and only the visible panel takes drops and language changes.
const TOOLS = ['framelines', 'compressor'];
const DEFAULT_TOOL = 'framelines';

const tabs = [...document.querySelectorAll('[data-tool]')];

function showTool(tool) {
  for (const tab of tabs) tab.setAttribute('aria-pressed', String(tab.dataset.tool === tool));
  for (const name of TOOLS) document.getElementById(`panel-${name}`).hidden = name !== tool;
}

for (const tab of tabs) tab.addEventListener('click', () => showTool(tab.dataset.tool));
showTool(DEFAULT_TOOL);
