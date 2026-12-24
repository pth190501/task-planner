const assert = require('node:assert/strict');
const TPFigma = require('../src/modules/figma/figma.js');

const rest = {
  document: {
    children: [
      { id: '0:1', name: 'Cover', type: 'CANVAS', children: [{ id: '0:2', name: 'Cover Frame', type: 'FRAME' }] },
      { id: '1:1', name: 'Main', type: 'CANVAS', children: [
        { id: '1:2', name: 'Auth', type: 'SECTION', children: [
          { id: '1:3', name: 'Login / Default', type: 'FRAME', children: [{ id: '1:4', name: 'Title', type: 'TEXT' }] },
          { id: '1:5', name: 'Login / Error', type: 'FRAME', children: [] }
        ] },
        { id: '1:6', name: 'Home', type: 'FRAME', children: [] }
      ] }
    ]
  }
};
const restFrames = TPFigma.parse(JSON.stringify(rest));
assert.equal(restFrames.length, 3);
assert.equal(restFrames[0].nodeCount, 1);
const restGroups = TPFigma.group(restFrames);
assert.equal(restGroups.length, 2);
assert.deepEqual(restGroups.find((frame) => frame.base === 'Login').states, ['Default', 'Error']);

const xml = '<file><canvas name="Cover"><frame id="c1" name="Cover frame"/></canvas><canvas name="Main"><section name="Auth"><frame id="m1" name="Login / Default"/><frame id="m2" name="Login / Error"/></section><frame id="m3" name="Home"/></canvas></file>';
const xmlGroups = TPFigma.group(TPFigma.parse(xml));
assert.equal(xmlGroups.length, 2);
assert.deepEqual(xmlGroups.find((frame) => frame.base === 'Login').states, ['Default', 'Error']);

const listFrames = TPFigma.parse('Login\n- Home\n# ghi chú');
assert.deepEqual(listFrames.map((frame) => frame.name), ['Login', 'Home']);
assert.equal(TPFigma.fileKey('https://www.figma.com/design/zlEC3PlD37tAJLFbdUGCnm/Homepage?node-id=1-2'), 'zlEC3PlD37tAJLFbdUGCnm');

console.log('figma ok');
