const park = document.querySelector('.winter-park');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const layer = document.createElement('div');
layer.className = 'snowfall';
layer.setAttribute('aria-hidden', 'true');
(park || document.body).append(layer);

function snowfall() {
  layer.replaceChildren();
  if (reduced.matches || !Element.prototype.animate) return;
  const { width, height } = layer.getBoundingClientRect();
  const count = Math.min(64, Math.ceil(width / 15));
  for (let i = 0; i < count; i++) {
    const flake = document.createElement('i');
    const crystal = i % 6 === 0;
    flake.textContent = crystal ? '❄︎' : '•';
    layer.append(flake);
    const x = Math.random() * width;
    const speed = 2800 + Math.random() * 1900;
    const size = crystal ? 0.9 : 0.3 + Math.random() * 0.6;
    const opacity = (park ? .66 : .5) * size;
    const transform = (dx, dy, angle) => 'translate3d(' + (x+dx) + 'px,' + dy + 'px,0) scale(' + size + ') rotate(' + angle + 'deg)';
    const effect = flake.animate([
      {transform: transform(0,0,0), opacity:0},
      {transform: transform(-24,height*.35,65), opacity, offset:.35},
      {transform: transform(10,height*.7,105), opacity, offset:.7},
      {transform: transform(-12,height+30,165), opacity:0}
    ], { duration:speed, delay:-Math.random()*speed*.88 });
    effect.onfinish = () => flake.remove();
  }
}
snowfall();
reduced.addEventListener('change', snowfall);
