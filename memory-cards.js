/*
 * Card faces for the memory game.
 *
 * Each entry is one matching face, with a stable `id` used by the game rules.
 * Harder levels repeat these faces when they need more pairs; copies of the
 * same face always match each other. `name` is read by screen readers. While
 * `image` is empty, or if a picture fails to load, the numbered placeholder
 * stays visible.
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

  const definitions = [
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
  ];

  const cards = definitions.map((card, index) => ({
    ...card,
    placeholder: {
      palette: palettes[index % palettes.length],
      pattern: index % 4,
    },
  }));

  return { cards, palettes };
});
