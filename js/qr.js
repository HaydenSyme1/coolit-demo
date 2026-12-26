// QR generation (qrcode-generator) and camera scanning (BarcodeDetector, falling back to jsQR).
// Both vendor libraries are loaded as classic scripts in index.html and expose globals.

/** Return an SVG string for the given text. */
export function qrSvg(text, { margin = 2 } = {}) {
  const qr = window.qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  const size = n + margin * 2;
  let d = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (qr.isDark(r, c)) d += `M${c + margin},${r + margin}h1v1h-1z`;
    }
  }
  return `<svg class="qr" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" aria-label="Ticket QR code"><rect width="${size}" height="${size}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

/** Plain-English help for a camera error, tuned for iPhone home-screen apps. */
export function cameraHelp(err) {
  const name = err?.name || '';
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (name === 'InsecureContext') {
    return { title: 'Camera needs the secure link', text: 'Open the app from its https link (the one start.command prints), add that to your Home Screen, and try again.' };
  }
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
    return {
      title: 'Camera access is off',
      text: ios
        ? 'On your iPhone open Settings → Apps → Safari → Camera and choose Ask or Allow. Then close Cool It fully (swipe it away), reopen it and tap Start camera.'
        : 'Allow camera access for this site in your browser settings, then tap Start camera again.',
    };
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') {
    return { title: 'No camera found', text: 'This device has no usable camera. Use Scan from a photo or type the code.' };
  }
  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') {
    return { title: 'Camera is busy', text: 'Another app is using the camera. Close it (or end the call), then tap Start camera.' };
  }
  if (name === 'Unsupported') {
    return { title: 'Live camera not supported here', text: 'Use Scan from a photo or type the code instead.' };
  }
  return { title: 'Couldn’t start the camera', text: `${err?.message || 'Unknown error'}. Try again, or use Scan from a photo.` };
}

function namedError(name, message) {
  const e = new Error(message);
  e.name = name;
  return e;
}

/** Decode a QR from a canvas-drawable source. Returns the text or null. */
async function decodeFrom(source, width, height, detector, canvas, ctx, attempts = 'dontInvert') {
  if (detector) {
    const codes = await detector.detect(source);
    return codes[0]?.rawValue || null;
  }
  if (!window.jsQR) return null;
  canvas.width = width; canvas.height = height;
  ctx.drawImage(source, 0, 0, width, height);
  const img = ctx.getImageData(0, 0, width, height);
  return window.jsQR(img.data, width, height, { inversionAttempts: attempts })?.data || null;
}

async function makeDetector() {
  if (!('BarcodeDetector' in window)) return null;
  try {
    const formats = await window.BarcodeDetector.getSupportedFormats();
    return formats.includes('qr_code') ? new window.BarcodeDetector({ formats: ['qr_code'] }) : null;
  } catch { return null; }
}

/**
 * Read a QR code from a photo (from <input type="file" accept="image/*" capture>).
 * Works on every phone, even when live camera access isn't available.
 */
export async function decodeImageFile(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Couldn’t read that photo'));
      el.src = url;
    });
    const detector = await makeDetector();
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    // Phone photos are large; try a couple of sizes so small or far-away codes still read.
    for (const max of [1100, 700, 1600]) {
      const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.round(img.naturalWidth * scale), h = Math.round(img.naturalHeight * scale);
      const text = await decodeFrom(img, w, h, detector, canvas, ctx, 'attemptBoth');
      if (text) return text;
      if (detector) break;
    }
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Start scanning from the rear camera into `video`. Calls onCode(text) for each decode
 * (debounced per code). Returns { stop, needsTap, resume }:
 *  - needsTap: iOS sometimes blocks the video until the user taps; call resume() from a tap.
 * Options: onEnded() is called if the camera stops by itself (e.g. the app went to the background).
 */
export async function startScanner(video, onCode, { onEnded } = {}) {
  if (!window.isSecureContext) throw namedError('InsecureContext', 'Camera needs https');
  const media = navigator.mediaDevices;
  if (!media?.getUserMedia) throw namedError('Unsupported', 'No camera API');

  // Ask for the camera first, while the tap that started this still counts.
  let stream;
  try {
    stream = await media.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
  } catch (err) {
    if (err.name !== 'OverconstrainedError' && err.name !== 'ConstraintNotSatisfiedError') throw err;
    stream = await media.getUserMedia({ video: true, audio: false });
  }

  // iOS home-screen apps only play camera video inline, muted and on autoplay.
  video.muted = true;
  video.playsInline = true;
  video.setAttribute('muted', '');
  video.setAttribute('playsinline', '');
  video.setAttribute('autoplay', '');
  video.srcObject = stream;
  let needsTap = false;
  try { await video.play(); } catch { needsTap = true; }

  const detector = await makeDetector();
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  let running = true;
  let last = '';
  let lastAt = 0;

  const emit = (text) => {
    const now = Date.now();
    // The same code still in view isn't a new scan. It has to leave the camera for 2 seconds first,
    // or a good ticket held a moment too long would come up as "already used".
    const same = text === last && now - lastAt < 2000;
    lastAt = now;
    if (same) return;
    // onCode returns false when it's busy with someone else: don't count this one as seen yet.
    last = onCode(text) === false ? '' : text;
  };

  const tick = async () => {
    if (!running) return;
    if (video.readyState >= 2 && video.videoWidth) {
      try {
        const w = 480;
        const h = Math.round((video.videoHeight / video.videoWidth) * w) || 360;
        const text = await decodeFrom(video, w, h, detector, canvas, ctx);
        if (text) emit(text);
      } catch { /* frame not ready */ }
    }
    setTimeout(tick, 160);
  };
  tick();

  const stop = () => {
    running = false;
    stream.getTracks().forEach((t) => t.stop());
    video.srcObject = null;
  };
  // iOS stops the camera when the app is sent to the background.
  stream.getVideoTracks().forEach((t) => t.addEventListener('ended', () => { if (running) { stop(); onEnded?.(); } }));

  return {
    stop,
    needsTap,
    resume: () => video.play(),
  };
}
