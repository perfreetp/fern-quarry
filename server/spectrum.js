// 谱图生成:由样本种子确定性生成两套谱图(样本/对照),叠加高斯峰形
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const cache = new Map();

function genSpectra(seed, peaks) {
  const key = seed + ':' + peaks.length;
  if (cache.has(key)) return cache.get(key);
  const rnd = mulberry32(seed);
  const mk = (shift, scale) => {
    const pts = [];
    for (let mz = 50; mz <= 1400; mz += 0.5) {
      let y = 100 + 60 * rnd();
      for (const p of peaks) {
        const d = mz - (p.mz + shift);
        y += p.abundance * scale * Math.exp(-(d * d) / 0.18);
      }
      pts.push([+mz.toFixed(2), Math.round(y)]);
    }
    return pts;
  };
  const spectra = [
    { label: '样本谱图', color: '#2563eb', points: mk(0, 1) },
    { label: '对照谱图', color: '#dc2626', points: mk(0.15, 0.8) },
  ];
  cache.set(key, spectra);
  return spectra;
}

module.exports = { genSpectra };
