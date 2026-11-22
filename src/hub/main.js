import { mountAiButton } from '../shared/ai-button.js';
import { SITE, BOX_URL, boxParamLines } from '../box/prompt.js';
import { PHONE_CASE_URL, phoneModelLines } from '../phone-case/prompt.js';

function hubPrompt() {
  return [
    `You are helping me with the free 3D Print Hub at ${SITE}. It is a set of browser tools that generate 3D-printable models and export STL files. Everything runs in the browser.`,
    '',
    'TOOLS',
    `- Hinged Box: ${BOX_URL} - parametric box with a print-in-place or snap-on hinge, snap latch and a compartment insert.`,
    `- Phone Case: ${PHONE_CASE_URL} - custom-fit protective phone case (TPU recommended). Models: ${phoneModelLines().join(', ')}. Params: model, wall, back, clearance, lip, buttons=cutout|cover, cameraMargin, protectCamera, cameraRecess, buttonMargin, bumper, bumperAngle, bumperStyle=solid|hollow, bumperShell, backPattern (+ mode, depth, size, web), patternMargin, sidePattern (+ mode, depth, size, spacing). Example: ${PHONE_CASE_URL}?model=iphone-xr&wall=1.6&back=1.4&lip=1.2&buttons=cover (the tool page has its own "Use with AI" button with all limits).`,
    '',
    'WHAT TO DO',
    '- Pick the tool that fits my request and answer with one clickable link: the tool URL plus query parameters. I open it, check the 3D preview and press Download.',
    '- Missing params use defaults, values are clamped, unknown params are ignored. Sizes are in mm.',
    '- For the full details of a tool, ask me to open that tool page and press its "Use with AI" button, and paste the result here.',
    '',
    `HINGED BOX PARAMS (base ${BOX_URL}, add as ?name=value&name=value)`,
    ...boxParamLines(),
    '- Compartments (use only one): rows=3,2,1 (rows back to front, each number = columns in that row), cols=2,3, grid=3x2; handle=1 or none.',
    `- Example: ${BOX_URL}?width=120&depth=80&height=40&hinge=snap&rows=3,2,1`,
    '',
    'BEFORE PROPOSING A LINK, ASK ME',
    '- What I want to make, what it will hold or fit, the sizes it must have, and my printer bed size.',
  ].join('\n');
}

mountAiButton({ container: document.getElementById('ai'), label: 'Use with AI', getPrompt: hubPrompt });
