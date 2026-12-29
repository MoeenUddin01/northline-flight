const canvas = document.querySelector('#flight-canvas');
const toggle = document.querySelector('#motion-toggle');
const progressBar = document.querySelector('.progress-bar');
const route = document.querySelector('#route');
const marker = document.querySelector('#route-marker');
const routeLength = route.getTotalLength();
const chapters = [...document.querySelectorAll('.chapter')];
const phases = ['READY', 'CLIMB', 'CRUISE', 'PROFILE', 'APPROACH'];
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
const clamp = n => Math.max(0, Math.min(1, n));
function smooth(a, b, value) {
  const t = clamp((value - a) / (b - a));
  return t * t * (3 - 2 * t);
}
let motion = !reduced.matches;
let target = 0, position = 0, elapsed = 0, lastTime = 0;
let pointerX = 0, pointerY = 0, targetX = 0, targetY = 0;
let scene;
let lastRender = -Infinity, renderedPosition = NaN;

function setMotion(enabled) {
  motion = enabled;
  toggle.setAttribute('aria-pressed', String(!motion));
  toggle.innerHTML = motion ? 'Ⅱ <span>PAUSE MOTION</span>' : '▷ <span>RESUME MOTION</span>';
  document.body.classList.toggle('motion-paused', !motion);
}
function updatePage() {
  const max = document.documentElement.scrollHeight - window.innerHeight;
  target = max > 0 ? clamp(window.scrollY / max) : 0;
  progressBar.style.width = (target * 100) + '%';
  let phase = 0;
  chapters.forEach((chapter, i) => {
    if (chapter.getBoundingClientRect().top <= window.innerHeight * 0.5) phase = i;
  });
  document.body.dataset.phase = String(phase);
  document.querySelector('#hud-phase').textContent = phases[phase];
  const altitude = smooth(0.02, 0.42, target) * (1 - smooth(0.69, 1, target));
  const speed = smooth(0, 0.22, target) * (1 - smooth(0.8, 1, target));
  document.querySelector('#altitude').firstChild.nodeValue = Math.round(1200 + altitude * 6200).toLocaleString('en-US') + ' ';
  document.querySelector('#airspeed').firstChild.nodeValue = Math.round(82 * speed) + ' ';
  const point = route.getPointAtLength(routeLength * target);
  marker.setAttribute('cx', point.x);
  marker.setAttribute('cy', point.y);
}
toggle.addEventListener('click', () => setMotion(!motion));
reduced.addEventListener('change', event => setMotion(!event.matches));
window.addEventListener('scroll', updatePage, { passive: true });
window.addEventListener('resize', () => { updatePage(); if (scene) scene.resize(); });
document.addEventListener('visibilitychange', () => {
  lastTime = 0;
  if (!document.hidden) scene?.invalidate();
});
window.addEventListener('pointermove', event => {
  targetX = (event.clientX / window.innerWidth - 0.5) * 0.5;
  targetY = (event.clientY / window.innerHeight - 0.5) * 0.5;
}, { passive: true });
setMotion(motion);
updatePage();
position = target;

try {
  const { createFlightScene } = await import('./scene.js');
  scene = createFlightScene(canvas);
  scene.resize();
} catch (error) {
  console.warn('3D scene unavailable; showing the landscape fallback.', error);
  document.body.classList.add('scene-fallback');
  document.body.classList.remove('scene-loading');
  toggle.disabled = true;
  toggle.innerHTML = '3D <span>UNAVAILABLE</span>';
}

function frame(timestamp) {
  const delta = lastTime ? Math.min(0.1, (timestamp - lastTime) / 1000) : 0;
  lastTime = timestamp;
  if (document.hidden) {
    requestAnimationFrame(frame);
    return;
  }
  if (motion) {
    elapsed += delta;
    position += (target - position) * (1 - Math.exp(-delta * 7));
    pointerX += (targetX - pointerX) * 0.04;
    pointerY += (targetY - pointerY) * 0.04;
  } else position = target;
  const flight = smooth(0, 1, position);
  const climb = smooth(0.075, 0.4, position) * (1 - smooth(0.69, 1, position));
  const bank = Math.sin(flight * Math.PI * 2) * 0.7
    * smooth(0.2, 0.42, position) * (1 - smooth(0.72, 0.91, position));
  const pitch = 0.16 * smooth(0.06, 0.17, position) * (1 - smooth(0.26, 0.42, position))
    - 0.12 * smooth(0.72, 0.88, position) * (1 - smooth(0.94, 1, position));
  const airfieldStrength = Math.max(1 - smooth(0.23, 0.4, position), smooth(0.78, 0.97, position));
  const cloudStrength = 0.25 + 0.7 * smooth(0.18, 0.46, position) * (1 - smooth(0.67, 0.96, position));
  const profile = smooth(0.56, 0.7, position) * (1 - smooth(0.8, 0.94, position));
  const frameInterval = window.innerWidth < 700 ? 1000 / 24 : 1000 / 30;
  const changed = position !== renderedPosition || scene?.needsRender();
  if (scene && (motion || changed) && timestamp - lastRender >= frameInterval) {
    scene.render({
      flight, bank, pitch, altitude: climb, airfieldStrength, cloudStrength, profile,
      time: elapsed, pointerX, pointerY, motion
    });
    lastRender = timestamp;
    renderedPosition = position;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
