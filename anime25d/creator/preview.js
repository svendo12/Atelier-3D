import { jointLinks, markers } from './landmarks.js';
import { drawingLayers } from './layers.js';

export function createPreview(canvas, onPosition, onSelect) {
  const ctx = canvas.getContext('2d');
  let model, points, active, drag;
  let x = 0, y = 0, zoom = 1, scale = 1, editing = false;
  let existing = false, overlay;
  let frame = 0, resetPending = true;

  function redraw() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(paint);
  }

  function paint() {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    const pixelRatio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    if (!model) return;
    const board = model.artboard;
    const fit = Math.min(Math.max(1, width - 36) / board.width, Math.max(1, height - 36) / board.height);
    scale = fit * zoom;
    if (resetPending) {
      x = (width - board.width * scale) / 2;
      y = (height - board.height * scale) / 2;
      resetPending = false;
    }
    ctx.fillStyle = '#202638';
    ctx.fillRect(x, y, board.width * scale, board.height * scale);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    for (const { bitmap, rect } of drawingLayers(model)) ctx.drawImage(bitmap, ...rect);
    ctx.restore();
    if (existing) paintJoints();
    if (overlay) paintSuggestions();
  }

  function paintJoints() {
    ctx.strokeStyle = '#85dfed';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (const [child, parent] of jointLinks) {
      const a = points[child].position, b = points[parent].position;
      ctx.moveTo(x + a[0] * scale, y + a[1] * scale);
      ctx.lineTo(x + b[0] * scale, y + b[1] * scale);
    }
    ctx.stroke();
    for (const [id] of markers) {
      const { position: [px, py], source } = points[id];
      ctx.beginPath();
      ctx.arc(x + px * scale, y + py * scale, id === active ? 7 : 5, 0, 2 * Math.PI);
      ctx.fillStyle = id === active ? '#ffffff' : source === 'Vorschlag' ? '#f8b86a' : source === 'KI übernommen' ? '#dbb9ff' : '#85dfed';
      ctx.fill();
      ctx.strokeStyle = '#1a1f2c';
      ctx.stroke();
    }
  }

  function paintSuggestions() {
    for (const [id, { position: [px, py], kind }] of overlay.suggestions) {
      const ax = x + px * scale, ay = y + py * scale;
      const selected = overlay.selected === id;
      const size = selected ? 8 : 5;
      ctx.strokeStyle = selected ? '#f1d6ff' : '#ca9cff';
      ctx.lineWidth = selected ? 2.6 : 1.8;
      if (selected && existing && points[id]) {
        const [bx, by] = points[id].position;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(x + bx * scale, y + by * scale);
        ctx.lineTo(ax, ay);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.beginPath();
      if (kind === 'derived') {
        ctx.moveTo(ax, ay - size);
        ctx.lineTo(ax + size, ay);
        ctx.lineTo(ax, ay + size);
        ctx.lineTo(ax - size, ay);
        ctx.closePath();
      } else ctx.arc(ax, ay, size, 0, 2 * Math.PI);
      ctx.stroke();
    }
  }

  const observer = new ResizeObserver(() => {
    resetPending = true;
    zoom = 1;
    redraw();
  });
  observer.observe(canvas);

  function coords(event) {
    const rect = canvas.getBoundingClientRect();
    return [event.clientX - rect.left, event.clientY - rect.top];
  }

  function changeZoom(factor, [cx, cy] = [canvas.clientWidth / 2, canvas.clientHeight / 2]) {
    if (!model) return;
    const next = Math.max(.65, Math.min(8, zoom * factor));
    x = cx - (cx - x) * next / zoom;
    y = cy - (cy - y) * next / zoom;
    zoom = next;
    redraw();
  }

  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('wheel', event => {
    if (!model) return;
    event.preventDefault();
    const factor = Math.exp(-Math.max(-120, Math.min(120, event.deltaY)) * .003);
    changeZoom(factor, coords(event));
  }, { passive: false });
  canvas.addEventListener('pointerdown', event => {
    if (!model || drag) return;
    const [cx, cy] = coords(event);
    let id;
    let nearest = 15;
    if (editing && existing && event.button === 0 && !event.shiftKey) {
      for (const [key] of markers) {
        const [px, py] = points[key].position;
        const distance = Math.hypot(cx - x - px * scale, cy - y - py * scale);
        if (distance < nearest || (distance === nearest && key === active)) {
          nearest = distance;
          id = key;
        }
      }
    }
    drag = { pointer: event.pointerId, id, x: cx, y: cy, start: id && points[id].position };
    canvas.setPointerCapture(event.pointerId);
    canvas.classList.add('is-dragging');
    if (id) onSelect(id);
  });
  canvas.addEventListener('pointermove', event => {
    if (!drag || drag.pointer !== event.pointerId) return;
    const [cx, cy] = coords(event);
    const dx = cx - drag.x, dy = cy - drag.y;
    if (drag.id) onPosition(drag.id, [drag.start[0] + dx / scale, drag.start[1] + dy / scale]);
    else {
      x += dx;
      y += dy;
      drag.x = cx;
      drag.y = cy;
      redraw();
    }
  });
  canvas.addEventListener('lostpointercapture', () => {
    drag = undefined;
    canvas.classList.remove('is-dragging');
  });

  function fit() {
    zoom = 1;
    resetPending = true;
    redraw();
  }

  return {
    show(drawing, joints, selected, showMarkers, canEdit = showMarkers, aiOverlay) {
      if (model !== drawing) fit();
      model = drawing;
      points = joints;
      active = selected;
      existing = showMarkers;
      editing = canEdit;
      overlay = aiOverlay;
      redraw();
    },
    zoom: changeZoom,
    fit
  };
}
