// Miniature tools and collectibles. Coordinates are in a 48 unit square.
const colors = {
  red: ['#ff8054', '#f54632', '#be2931'],
  scarlet: ['#ffac68', '#ff5831', '#dc2824'],
  blue: ['#63e0fa', '#219fd8', '#196cb2'],
  ivory: ['#fffdf1', '#fff3cd', '#edc68c'],
  wood: ['#ffdb8a', '#db904b', '#a7572b'],
  sand: ['#ffdf8a', '#f6bc5b', '#df8c3e'],
  shade: ['#db9245', '#bf7231', '#8d4a29'],
  gold: ['#fff69a', '#ffcb35', '#ec7f13'],
  pink: ['#ffceca', '#ff8d9e', '#e75880'],
  orange: ['#ffcf62', '#ff8b27', '#f15123'],
  sea: ['#72eee3', '#22c5cf', '#158bba']
};
const ink = '#593024', sandInk = '#814723';
const paint = color => colors[color] ? '@' + color : color;
const path = (d, fill, width = 0, stroke = ink) =>
  `<path d="${d}" fill="${paint(fill)}"${width ? ` stroke="${stroke}" stroke-width="${width}"` : ''}/>`;
const line = (d, color, width = 1.5) => path(d, 'none', width, color);
const oval = (x, y, rx, ry, fill, width = 0, stroke = ink) =>
  `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${paint(fill)}"${width ? ` stroke="${stroke}" stroke-width="${width}"` : ''}/>`;
const dot = (x, y, r, color) => oval(x, y, r, r, color);
const group = (transform, contents) => `<g transform="${transform}">${contents}</g>`;
const shadow = (x=24, y=42, rx=19, ry=2.8) => `<g opacity=".18">${oval(x,y,rx,ry,'#854222')}</g>`;
const shaft = (y1,y2) =>
  line(`M24 ${y1}V${y2}`,ink,6.7) +
  line(`M24 ${y1}V${y2}`,'#e99741',3.9) +
  line(`M23 ${y1}V${y2}`,'#ffe6a5',1.65);

function dig() {
  const head = 'M14 31Q14 29 16 29H32Q34 29 34 31L33.4 40Q33 45 26 49Q24 50 22 49Q15 45 14.6 40Z';
  return shadow(14,43,11,2) + group('rotate(42 24 24)',
    shaft(12,33) +
    path('M21 14Q15 10 15.7 3Q16 .7 18 .7H30Q32 .7 32.3 3Q33 10 27 14V16H21ZM20.2 5Q20.1 9 24 11Q27.9 9 27.8 5Z','red',1.7) +
    line('M18.5 2.7H28','#ffd6aa',1.5) +
    path(head, 'red', 1.8) +
    path('M16 35Q20 32 24 33Q29 32 32 35L31.5 40Q30 44 24 47.1Q18 44 16.5 40Z','#bb3028') +
    path('M17.5 35Q25 33.8 30.5 35Q31 41 24 45Q17.5 42 17.5 35Z','scarlet') +
    path('M21 27Q24 26 27 27L26 36Q24 40 22 36Z','red',1.2,'#a82820') +
    line('M23 28.7L23.5 34M16.4 31.3H19M17.1 37Q17.4 41 20 42.6','#ffcf98',1.4)
  );
}

function raise() {
  return shadow() +
    group('rotate(-40 26 22)',
      path('M10 12L14 35C15 41 36 42 38 35L42 12Z','red',1.8) +
      path('M41 14L37.2 34Q36 38 25 38.7Q34 37 34 34L36 17Z','#b32629') +
      path('M13 16L16.6 34Q18 36 21 36L18.4 17Z','#ff8353') +
      line('M15.3 20L17 30','#ffc88c',1.7) +
      line('M13 20C10 42 43 43 39 20',ink,3.6) +
      line('M13 20C10 42 43 43 39 20','#fff2c3',1.9) +
      oval(38.9,20.8,2.2,2.3,'#ffbb65',1.2) +
      oval(26,12,17.8,6.8,'scarlet',1.7) +
      oval(26,11.6,14.4,4.4,'#a73326') +
      path('M12.4 12.8Q15.5 9.4 21 9T31 9Q35 9.1 39.3 13Q26 18.4 12.4 12.8Z','sand') +
      line('M16 15.1Q25 18.5 37 15.8','#ffbf7e',1.15)
    ) +
    path('M16 16Q9 17 7 22C4 28 10 29 8 35L3 39Q1 43 6 43L23 43Q27 42 23 39Q19 35 15 35C15 27 10 25 18 19Z','sand') +
    line('M14 16.8Q6.4 18 6.4 24C6 28 9.5 30 8 35L3 39Q1 43 6 43L23 43Q27 42 23 39Q19 35 15 35Q15 31 13.6 28',sandInk,1.5) +
    line('M10 19.7Q6 24 10.2 28M6 40L10.5 36.7Q13.1 35.5 16 37.2','#fff1a9',1.75) +
    dot(18.3,40,1.1,'#bf6b2b') + dot(12.5,38.6,.72,'#ce7a35') +
    dot(18.5,31.2,1.25,'#d17723') + dot(4,32.5,1,'#d89024');
}

function smooth() {
  return shadow(15,43,12,2) + group('translate(2.7 -1.6) rotate(38 24 24)',
    shaft(6,33) +
    path('M20.5 4C20.5 -.5 27.5 -.5 27.5 4L27.2 13Q24 14.5 20.8 13Z','blue',1.65) +
    line('M22.6 4V10','#cef7fd',1.4) +
    path('M11 35L21 29V27H27V29L37 35V43.5Q35.2 47 33.6 44L33 38H30L29 46Q27.4 48.4 25.8 46L25.4 38H22.6L22 46Q20.4 48.4 18.8 46L18.3 38H15.2L14.3 43.5Q12.7 47 11 44Z','blue',1.75) +
    path('M12.1 35.5H35.9V37.4H12.1Z','#1b7bae') +
    line('M14 34.5H33M22.9 29V30L19 32M12.7 38L12.5 42M20.1 38.5V43M27.3 38.5V43','#b8f4fc',1.35)
  );
}

function wall() {
  return shadow() +
    path('M5 12L14 7L43 12V20L41 22L46 35L35 42L1.7 36L6.5 21L5 20Z','shade',1.7) +
    path('M5 12L13 13.5V19L16.5 19.7V14.2L24 15.6V21L27.5 21.6V16.2L35 17.5V25L33.5 26L35 42L1.7 36L6.5 21L5 20Z','sand',1.6) +
    path('M5 12L13.5 6.8L21.5 8.1L13 13.5ZM16.5 14.2L25 9L32.5 10.3L24 15.6ZM27.5 16.2L36 11L43.5 12.3L35 17.5Z','#ffedac',1.3,sandInk) +
    path('M13 13.5L21.5 8.1V11L16.5 14.2V19.7L13 19ZM24 15.6L32.5 10.3V13.2L27.5 16.2V21.6L24 21Z','#ba702e',1.2,sandInk) +
    path('M6.5 21L33.5 26V29L6 23.8Z','#d68532') +
    line('M6.5 21L33.5 26L41 21.6',sandInk,1.2) +
    line('M6 24.4L32.8 29.2M7 14L11 14.8M18.5 16.2L22 16.8M29.3 18.3L33.3 19','#fff0ab',1.5) +
    line('M5 29.5L14.5 31L15 26.2M34 35L25.5 33.3L25.4 38.5M35.5 33.2L42 29.4','#c0732c',1.1) +
    dot(10.4,33.6,1,'#ac5f2d') + dot(21.8,31,1,'#d38431') + dot(28,37.5,.8,'#ad5c27');
}

function tower() {
  return shadow() +
    path('M23 3Q28 1 33 4Q38 6.7 44.5 4.3Q42 10.4 37 12C30 14.4 29 8.3 23 11Z','red',1.55) +
    line('M26 4.4Q28 4 32 6.1','#ffce84',1.55) +
    line('M22.8 2.6V19',ink,2.9) + dot(22.8,2.7,1.9,ink) + dot(22.6,2.5,1.1,'#ffcf6e') +
    path('M10.5 19Q13 14 23 14Q33 14 35.5 18L34.5 24L11 24Z','#ffdf87',1.55) +
    oval(23,19,9.1,3.2,'shade') +
    path('M11 24Q10 35 5.5 39Q4 44 23 44.5Q42 44 40.5 39Q36 34 35 24Z','sand',1.8) +
    path('M27 25L34 24.8Q35.5 35 39.5 39Q40 42.3 27 43.3Q32 41 30 38Z','#d78234') +
    path('M11.5 24H34.5L35 27Q23 32 11 27Z','#bc6c2d') +
    path('M9 17L15.5 18.8V22L19.5 22.6V19L26.5 19V22.6L30.5 22V18.8L37 17V24Q23 30 9 24Z','sand',1.65) +
    line('M11 19L13.5 19.8M21.4 20.8H24.6M32.2 20L35 19M13.3 28.6L10 38.7','#fff0b2',1.7) +
    path('M19.4 39V33.7C19.4 29.4 25.6 29.4 25.6 33.7V39Q22.5 40.3 19.4 39Z','#974c24',1.2,sandInk) +
    path('M21.4 39V34Q22 30.2 25.1 33.4L25.2 38.9Z','#5f3523') +
    dot(15,35.5,.9,'#b66b29') + dot(34,39,1,'#a95b23');
}

function arch() {
  return shadow() +
    path('M5 17L13.5 10Q26 .5 40 13L42 24L46 37L37 43L26 39V28Q25 21 19 24L17 36L12 41L2 39Z','shade',1.8) +
    path('M5 17L13.5 10Q26 .5 40 13L34.5 18Z','#ffe8a3',1.25,sandInk) +
    path('M2 39L5 17Q17 4 34.5 18L37 43L26 41.5V30C26 21 14 20 14 29L13.6 41Z','sand',1.8) +
    path('M9.5 33L10.1 28C11 14 29 17.4 30.3 29.3L30.8 35L26 34.4V30C26 21 14 20 14 29L13.9 33.4Z','#ffdf8d',1.4,sandInk) +
    path('M16.5 16.4L23.8 17.1L22.5 23.2L17.9 22.8Z','#ffeca0',1.35,sandInk) +
    line('M10.5 25.2L14.1 26.5M12.9 21L16.1 24M28.6 23.8L24.9 25.2M30 29L26.2 29M35.6 28L41 24M34.7 21L40 16.4',sandInk,1.3) +
    line('M7 18.6Q10.3 14.7 16.3 14M6.7 22L5.3 34M27.1 17L32.3 19.5','#fff1b8',1.8) +
    line('M8 35L12.5 35.7M28 37L35.2 38M35.8 37.5L43.2 33','#c06f31',1.2);
}

function decor() {
  return shadow(23,41,19,3.4) +
    path('M3 40Q12 35 24 38Q32 37 39 42Q19 46 3 40Z','sand',1.2,sandInk) +
    group('rotate(15 24 24)',
      shaft(16,40) +
      path('M2 23Q14 18 24 21Q38 18 46 23Q40 28 33 26Q24 30 15 26Q7 28 2 23Z','#d77c4a',1.55) +
      path('M21.8 8V5C21.8 2.1 26.2 2.1 26.2 5V8Z','red',1.4) +
      path('M2 23C3.6 11 14 6.2 24 6.2S44.4 11 46 23Q41 19.3 36 23Q30.4 19.3 24 23Q17.9 19.3 12 23Q6.5 19.3 2 23Z','scarlet',1.8) +
      path('M24 6.5C18 9.7 13.8 15.5 12 23Q11.1 20.5 6.5 21.4Q8.9 11.7 24 6.5ZM24 6.5Q34.2 10 36 23Q30 19.4 24 23Z','ivory',1.1,'#b33525') +
      line('M15.7 17.7Q17.8 12.1 21.6 9.6M37.5 14L39.2 17','#ffb497',1.45)
    ) +
    dot(11,40,1,'#ba7135') + dot(28,41.6,.85,'#ac542a');
}

function boat() {
  return shadow() +
    line('M21.3 3V34',ink,2.9) +
    path('M21.4 3.3L11.5 6L21.4 9Z','red',1.55) +
    path('M17.6 11Q13 21 3.4 29L17.6 28.5Z','ivory',1.65) +
    path('M24.2 4.6Q38 16 42.3 28L24.2 26.6Z','ivory',1.65) +
    path('M25 10.3L30.8 12Q33.8 15 35.8 18.3L25 16.8Z','scarlet') +
    path('M25 20L37.4 21.1L40.7 27.1L25 25.8Z','red') +
    path('M3.6 31.6Q21 33.1 44.6 30L37.5 40L11 41Z','red',1.8) +
    line('M6.8 34Q22.8 35 41.7 32.7','#ffefba',2) +
    path('M3 40.1Q8 43 14 39Q19 42.2 24 38.8Q30 42.2 35 38.6Q39.3 41.3 45.3 38.5Q41 48 24 43.3Q10 47.7 3 40.1Z','sea',1.45,'#176984') +
    line('M13 42L16.4 42.3M24 41.1L28 42.2M35.3 41L38.3 41.5','#e6fffa',1.35);
}

function erase() {
  return shadow(22,42.7,17,2.3) +
    path('M4 30L28 6Q31 3 34 5.5L44 15Q46.5 17.4 44.1 20L22 43.5Q20 45.4 17.3 44.7L5.5 40.8Q3 39.7 3 37Z','pink',1.8) +
    path('M4 31L28 6Q31 3 34 5.5L42 13.5L17.5 38Q16 39.5 14 38Z','#ffa5ae',1.4,'#963d51') +
    path('M14.4 20L25 9.3L37.8 21.4L37 27.8L26.8 38.2L26 31.7Z','blue',1.65) +
    path('M26 31.7L37.8 21.4L37 27.8L26.8 38.2Z','#15629a',1.2) +
    line('M17.2 20L25.2 12M21.3 24L24.5 20.8M24.2 26.3L30.5 20','#bcf9fc',1.8) +
    line('M7.2 30.4L13 24.6M27.9 9.6L31.3 6.6','#fff2cf',1.9) +
    line('M33.8 42L36 40.7M39.1 36L42.3 36.6','#be4a5a',2.3);
}

function star() {
  return shadow(23,42,15,2.5) +
    path('M22.2 7C24.3 1.3 28.4 1.6 29 7.4L30.4 17.2L41.7 18.7C47.6 19.4 47 23.3 42.9 25.1L32.8 29.7L35.5 40.3C36.6 45.9 33.8 47 29.6 43L21.7 35L11.7 41.1C7.3 43.5 4.5 41.4 7.9 35.8L14.1 26.5L5.3 18.9C1.3 15.3 2.7 12.3 8.1 13.3L18.9 15.8Z','orange',1.9,'#803324') +
    path('M24.8 22L27 6.6L30.4 18.7L43 21.4L27.7 23.1L32.9 41.7L22.6 28.8L9 39.1L19.7 24.8L5.9 15.8L21.2 20.8Z','#ef5825') +
    path('M23.5 17.9L29.5 21.9L26.2 28.7L18.3 27.3L17.8 20.8Z','#ff9733') +
    line('M21 16L24 7M7 15.7L14 17M10.2 36L15 28.8','#ffe17c',1.8) +
    [[25.1,13,1.5],[23.6,18.6,1.3],[28.8,23.3,1.25],[34.3,22.8,1.5],[27.7,30.4,1.35],[30.2,35.4,1.13],[17.1,29.5,1.5],[18,22,1.4],[13.2,19.3,1.15],[22.8,24.3,2.2]].map(([x,y,r])=>dot(x,y,r,'#fff4a9')).join('');
}

function torch() {
  return shadow(15,44,8,2.2) + group('rotate(23 24 24)',
    shaft(27,45) +
    path('M18.2 23C12.6 20 13.6 13.5 14.1 9Q16.6 13.3 18.1 12.9C17.7 8.8 21.1 5.7 20.3 2.4C25.3 3.6 29.5 8 28.9 11.4Q32.2 10.5 32.4 6C37.7 15 33.7 21 30.3 23Z','scarlet',1.7) +
    path('M20 22Q15 19 17.4 15L20.1 17Q23.5 11.6 22.3 7.4Q29.9 11.1 27.7 17.3L31.5 14Q32 21 28 22Z','gold') +
    path('M21 22L24 14L27 22Z','#fff9ae') +
    path('M14.5 21L18.8 33.5Q24 36 29.2 33.5L33.5 21Z','wood',1.7) +
    line('M19 23L21 32M29 23L27 32M24 23L24 34','#8f4524',1.6) +
    line('M16 25.5L31 27.2M18 30.3L29.6 29.3','#ffd26b',1.9) +
    path('M14 20Q24 21.4 34 20L33.2 23.7Q24 25.5 14.8 23.7Z','shade',1.6) +
    line('M17 22L23 22.6','#ffc65a'));
}

function chest() {
  return shadow() +
    path('M7 23L4 13Q3 5.6 11 5L33 4.5Q39.4 4 41 10L42 21L35.5 26Z','wood',1.8) +
    path('M10.4 21L8 10L33 9L36 22Z','#6f3521',1.5) +
    line('M14.3 7.2L14 11M28.1 6.7L28.6 10.4','#ffdb5e',3.5) +
    path('M4 26L13 19L43 22L42 38L33.3 44L5 40Z','shade',1.9) +
    path('M4 26L33 29L33.3 44L5 40Z','wood',1.4) +
    line('M5 33.8L33 37L42.3 31.4','#8d4822',1.5) +
    line('M8.4 28L9.2 40M29.4 30L29.7 42.3','#ffcb40',3.4) +
    [[11,23],[17,19],[23,21],[29,18],[36,22],[17,24],[26.5,25],[32,24]].map(([x,y])=>oval(x,y,4.4,3.5,'gold',1.3,'#ad5c18')).join('') +
    path('M4 24L33 27L43 21L43 25L33 31L4 28Z','gold',1.4) +
    path('M15.4 28L22.5 28.8V35L16 34.3Z','gold',1.25) +
    dot(19,31.5,1.25,ink) +
    path('M36 1.4L38.2 7.6L44 9.2L38.6 11.3L36.4 17L34.5 11.3L28.4 9.4L34.3 7.6Z','#fffac0',1.25,'#ce7818') +
    line('M14.8 17V22M12.3 19H17.2','#fffcc8',1.7);
}

function bridge() {
  return shadow(22,42,19,3) +
    line('M6 34L22 8M24 43L41 16','#6e4127',4) +
    Array.from({length:5},(_,i)=>group(`translate(${19.4-i*4} ${3.2+i*6.6}) rotate(${[1,-2,2,-1,0][i]} 13 5)`,
      path('M0 1L23.5 4Q25 4 25 6L23.2 11L-1 8L-1.5 5Z','shade',1.65) +
      path('M0 1L23.5 4L21 9L-1.5 5.6Z','wood',1.15) +
      line('M5.8 3.4L13 4.4M15.5 6.7L19 7.2','#ffe399',1) +
      dot(2.8,3.7,.78,ink) + dot(19.8,6,.78,ink)
    )).join('') +
    [[5.3,36],[23,39],[22,8.6],[41.1,12]].map(([x,y])=>group(`translate(${x} ${y})`,
      path('M-2.7 -5H2.7V3Q0 5 -2.7 3Z','wood',1.3) +
      oval(0,-4.7,2.7,1.65,'#ffdd91',1.25) +
      line('M-2 0Q0 1.4 2 0','#ffe2ac',1.3)
    )).join('');
}

function shell() {
  return shadow(24,42,14,2) + group('rotate(9 24 24)',
    path('M17 34L13 39Q11 43 17 43L24 40L31 43Q37 43 35 39L31 34Z','pink',1.6) +
    path('M19 39Q4 31 3 22Q2 17 6.5 16Q7 10 12 10Q15.6 4 19.8 6Q24 2 28.2 6Q32.4 4 36 10Q41 10 41.5 16Q46 17 45 22Q44 31 29 39Q24 42 19 39Z','pink',1.85) +
    path('M19.8 7L22.3 35L14.1 10L19.7 36L7.1 16L17.5 35Q11 30 7 27L20 39Q24 41.5 28 39L41 27L30.5 35L41 16L28.3 36L34 10L25.7 35L28.1 7Q24 2.9 19.8 7Z','#ffe0bd') +
    line('M19.8 6L22.6 31.4M28.2 6L25.4 31.4M12 10L20 33M36 10L28 33M6.5 16L17.5 33M41.5 16L30.5 33','#b94658',1.3) +
    line('M23 9L23.6 23M16 10L18.7 20M32 10L29.3 20M10 15L13.8 22M38 15L34.2 22','#fff8df',1.7) +
    path('M19 38Q24 33 29 38Q24 42 19 38Z','#ffedca',1.1,'#af4048')
  );
}

function crab() {
  const arms = () =>
    line('M17 28L11 26L8 21M16 29L7 31L3 35M16 32L10 35L7 40M20 34L15 38L13 42',ink,4.3) +
    line('M17 28L11 26L8 21M16 29L7 31L3 35M16 32L10 35L7 40M20 34L15 38L13 42','#ed5129',2) +
    path('M8 24Q-3 18 6.6 7L9.3 15L15 10Q19.3 21 8 24Z','scarlet',1.7) +
    line('M5.4 14Q4.4 17 7 19.5','#ffc778',1.65);
  return shadow() + arms() + group('translate(48 0) scale(-1 1)',arms()) +
    oval(24,28,14.1,10.1,'scarlet',1.85) +
    path('M13 30Q24 36 35 30Q31 37 24 37Q17 37 13 30Z','#ffac62') +
    [18.7,29.3].map(x=>oval(x,18.8,4.3,5.5,'ivory',1.65) + dot(x+.6,19,2.1,ink) + dot(x+1,18.4,.7,'white')).join('') +
    line('M20.7 28.2Q24 31.6 27.3 28.2',ink,1.7) +
    dot(15.4,28,1.2,'#ffbd81') + dot(32.6,28,1.2,'#ffbd81');
}

const glyphs = { dig, raise, smooth, wall, tower, arch, decor, boat, erase, star, torch, chest, bridge, shell, crab };
let count = 0;
export function icon(id) {
  if (!Object.hasOwn(glyphs,id)) return '';
  const prefix = 'mini' + (++count) + '-';
  const used = new Set();
  const drawing = glyphs[id]().replace(/@([a-z]+)/g, (_,name) => {
    used.add(name);
    return `url(#${prefix}${name})`;
  });
  const defs = [...used].map(name =>
    `<linearGradient id="${prefix}${name}" x1="26%" x2="62%" y1="0%" y2="100%">${colors[name].map((color,i)=>`<stop offset="${i*.5}" stop-color="${color}"/>`).join('')}</linearGradient>`
  ).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="48" height="48" aria-hidden="true" focusable="false" stroke-linejoin="round" stroke-linecap="round"><defs>${defs}</defs>${drawing}</svg>`;
}
