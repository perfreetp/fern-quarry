/** 内置示例底稿:一段造像衣纹 + 一件法器(金刚杵)装饰,供圈样演示。 */
export const SAMPLE_ARTWORK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="620" viewBox="0 0 900 620">
  <rect x="0" y="0" width="900" height="620" fill="none"/>
  <g id="drapery" fill="none" stroke="#c8a24a" stroke-width="3">
    <path d="M 60 60 C 140 120, 120 220, 200 280 C 260 326, 250 400, 210 460"/>
    <path d="M 100 60 C 180 130, 160 230, 240 290 C 300 336, 290 410, 250 470"/>
    <path d="M 140 60 C 220 140, 200 240, 280 300 C 340 346, 330 420, 290 480"/>
    <path d="M 180 60 C 260 150, 240 250, 320 310 C 380 356, 370 430, 330 490"/>
    <path d="M 60 60 C 140 120, 120 220, 200 280" stroke-width="6"/>
    <path d="M 230 120 C 300 170, 320 240, 300 300" stroke="#8a5a2a"/>
    <path d="M 250 140 C 310 185, 325 245, 308 295" stroke="#8a5a2a"/>
  </g>
  <g id="lotus-petal" transform="translate(420 80)">
    <path d="M 0 90 C -45 55, -40 10, 0 -20 C 40 10, 45 55, 0 90 Z" fill="#a34a3c"/>
    <path d="M 0 70 C -25 48, -22 15, 0 -5 C 22 15, 25 48, 0 70 Z" fill="#c8a24a"/>
    <circle cx="0" cy="35" r="8" fill="#3c6e8a"/>
  </g>
  <g id="vajra" transform="translate(620 300)" stroke="#6a4a8a" fill="#8a6aaa" stroke-width="2">
    <rect x="-90" y="-10" width="180" height="20" rx="8"/>
    <circle cx="0" cy="0" r="22" fill="#c8a24a"/>
    <path d="M -90 0 C -130 -30, -150 -30, -160 0 C -150 30, -130 30, -90 0 Z"/>
    <path d="M 90 0 C 130 -30, 150 -30, 160 0 C 150 30, 130 30, 90 0 Z"/>
    <path d="M -100 -6 L -150 -6 M -100 6 L -150 6 M 100 -6 L 150 -6 M 100 6 L 150 6" fill="none"/>
  </g>
  <g id="scroll-band" transform="translate(80 520)" fill="none" stroke="#3c6e8a" stroke-width="3">
    <path d="M 0 0 q 25 -35 50 0 q 25 35 50 0 q 25 -35 50 0 q 25 35 50 0 q 25 -35 50 0 q 25 35 50 0"/>
    <path d="M 0 18 q 25 -35 50 0 q 25 35 50 0 q 25 -35 50 0 q 25 35 50 0 q 25 -35 50 0 q 25 35 50 0" stroke="#c8a24a"/>
  </g>
  <g id="floret" transform="translate(480 480)">
    <g fill="#a34a3c">
      <ellipse cx="0" cy="-28" rx="10" ry="24"/>
      <ellipse cx="0" cy="28" rx="10" ry="24"/>
      <ellipse cx="-28" cy="0" rx="24" ry="10"/>
      <ellipse cx="28" cy="0" rx="24" ry="10"/>
    </g>
    <circle r="12" fill="#c8a24a"/>
    <circle r="5" fill="#8a5a2a"/>
  </g>
</svg>`;
