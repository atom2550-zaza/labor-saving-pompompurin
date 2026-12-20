/*
 * Card faces for the memory game.
 *
 * The first twelve "base" faces are always used, in their original order.
 * Higher difficulties add random faces from the "extra" pair-art pool to
 * make up the remaining pairs. Every round shows each selected face twice,
 * and `name` is read by screen readers. While `image` is empty, or if a
 * picture fails to load, the numbered placeholder stays visible.
 */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MemoryCards = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // Eight easy-to-tell-apart placeholder colours. Each face also gets a
  // different pattern and its number, so colour is never the only difference.
  const palettes = [
    { background: '#FFE4A3', ink: '#7A451A', accent: '#F4B84A' },
    { background: '#FFE0E6', ink: '#7E3245', accent: '#F29AB0' },
    { background: '#DDF1D5', ink: '#325A3D', accent: '#8FCB9B' },
    { background: '#DDEBFF', ink: '#2F5075', accent: '#7CAEEC' },
    { background: '#F1E0FF', ink: '#573772', accent: '#C4A1E0' },
    { background: '#FFE1CA', ink: '#713E25', accent: '#F0A56D' },
    { background: '#D8F2EE', ink: '#275A58', accent: '#80CEC4' },
    { background: '#F5E5D2', ink: '#573D26', accent: '#D7B58E' },
  ];

  const baseDefinitions = [
    { id: 'card-01', name: 'นกน้อย', image: 'assets/memory/01_bird.webp' },
    { id: 'card-02', name: 'ปอมปอม', image: 'assets/memory/02_pompompurin.webp' },
    { id: 'card-03', name: 'กระรอกน้อย', image: 'assets/memory/03_squirrel.webp' },
    { id: 'card-04', name: 'แฮมสเตอร์สีเหลือง', image: 'assets/memory/04_hamster_yellow.webp' },
    { id: 'card-05', name: 'ลิงน้อย', image: 'assets/memory/05_monkey.webp' },
    { id: 'card-06', name: 'แฮมสเตอร์เหลืองขาว', image: 'assets/memory/06_hamster_yellow_white.webp' },
    { id: 'card-07', name: 'ลูกเจี๊ยบ', image: 'assets/memory/07_chick.webp' },
    { id: 'card-08', name: 'พุดเดิ้ล', image: 'assets/memory/08_poodle.webp' },
    { id: 'card-09', name: 'กบน้อย', image: 'assets/memory/09_frog.webp' },
    { id: 'card-10', name: 'แฮมสเตอร์ขาวน้ำตาล', image: 'assets/memory/10_hamster_white_brown.webp' },
    { id: 'card-11', name: 'กระต่ายน้อย', image: 'assets/memory/11_bunny.webp' },
    { id: 'card-12', name: 'หนูน้อย', image: 'assets/memory/12_mouse.webp' },
  ].map((card) => ({ ...card, group: 'base' }));

  const characters = [
    { code: '01_squirrel', name: 'กระรอกน้อย' },
    { code: '02_hamster_yellow', name: 'แฮมสเตอร์สีเหลือง' },
    { code: '03_monkey', name: 'ลิงน้อย' },
    { code: '04_hamster_yellow_white', name: 'แฮมสเตอร์เหลืองขาว' },
    { code: '05_chick', name: 'ลูกเจี๊ยบ' },
    { code: '06_poodle', name: 'พุดเดิ้ล' },
    { code: '07_frog', name: 'กบน้อย' },
    { code: '08_hamster_white_brown', name: 'แฮมสเตอร์ขาวน้ำตาล' },
    { code: '09_bunny', name: 'กระต่ายน้อย' },
    { code: '10_mouse', name: 'หนูน้อย' },
    { code: '11_bird', name: 'นกน้อย' },
    { code: '12_pompompurin', name: 'ปอมปอม' },
  ];

  // The 66 pair pictures are the unique two-character combinations, in the
  // same numbered order as the supplied files.
  const pairDefinitions = [];
  let pairNumber = 0;
  for (let first = 0; first < characters.length; first += 1) {
    for (let second = first + 1; second < characters.length; second += 1) {
      pairNumber += 1;
      const prefix = String(pairNumber).padStart(2, '0');
      const a = characters[first];
      const b = characters[second];
      pairDefinitions.push({
        id: `pair-${prefix}`,
        name: `${a.name}กับ${b.name}`,
        image: `assets/memory/extra/${prefix}_${a.code}__x__${b.code}.webp`,
        group: 'extra',
      });
    }
  }

  const cards = [...baseDefinitions, ...pairDefinitions].map((card, index) => ({
    ...card,
    placeholder: {
      palette: palettes[index % palettes.length],
      pattern: index % 4,
    },
  }));

  return { cards, palettes };
});
