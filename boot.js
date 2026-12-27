// If any file fails to load or run, say so on screen instead of leaving a dead button.
addEventListener('error', e => {
  const box = document.getElementById('err');
  if (box) box.textContent = `Something broke: ${String(e.message || (e.target && e.target.src) || 'a file did not load').slice(0, 140)}. Reload the page.`;
}, true);
// without this a failed start would let the form submit nowhere
document.addEventListener('submit', e => e.preventDefault(), true);
