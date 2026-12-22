import * as T from './vendor/three.js';

export const PALETTE = { opus: '#ff875e', sonnet: '#8e8aff', haiku: '#47dec2', fable: '#ff80bd', other: '#a0bdd7' };
export const hash = (text) => [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
export function random(seed) {
  return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
}

export function texture(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'), w, h);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

export function panel(parent, map, w, h, x, y, z, angle = 0, transparent = false) {
  const mesh = new T.Mesh(new T.PlaneGeometry(w, h),
    new T.MeshBasicMaterial({ map, transparent, toneMapped: false, depthWrite: !transparent }));
  mesh.position.set(x, y, z);
  mesh.rotation.y = angle;
  parent.add(mesh);
  return mesh;
}

// Draw the static, opaque parts of a room in two calls, including the emissive trim.
export class Batch {
  solid = [];
  lit = [];

  add(g, color, x, y, z, rotation, lit = false) {
    if (g.index) g = g.toNonIndexed();
    g.deleteAttribute('uv');
    if (rotation) {
      if (typeof rotation === 'number') g.rotateY(rotation);
      else g.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(...rotation)));
    }
    g.translate(x, y, z);
    const c = new T.Color(color);
    const rgb = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < rgb.length; i += 3) c.toArray(rgb, i);
    g.setAttribute('color', new T.BufferAttribute(rgb, 3));
    (lit ? this.lit : this.solid).push(g);
  }

  // Boxes and cylinders use their bottom y as anchor.
  box(c, w, h, d, x, y, z, rotation, glow = false) {
    this.add(new T.BoxGeometry(w, h, d), c, x, y + h / 2, z, rotation, glow);
  }

  soft(c, w, h, d, x, y, z, r = 0.06, rotation) {
    this.add(new T.RoundedBoxGeometry(w, h, d, 1, r), c, x, y + h / 2, z, rotation);
  }

  tube(c, top, base, h, x, y, z, rotation, glow = false) {
    this.add(new T.CylinderGeometry(top, base, h, 16), c, x, y + h / 2, z, rotation, glow);
  }

  build(group) {
    for (const parts of [this.solid, this.lit]) {
      if (!parts.length) continue;
      const lit = parts === this.lit;
      const material = lit ? new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false })
        : new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 });
      const mesh = new T.Mesh(T.mergeGeometries(parts), material);
      mesh.castShadow = mesh.receiveShadow = !lit;
      group.add(mesh);
      parts.length = 0;
    }
  }
}

export function radial(ctx, x, y, r, color, tail = 'transparent') {
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, r);
  gradient.addColorStop(0, color);
  gradient.addColorStop(1, tail);
  ctx.fillStyle = gradient;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

export const flare = texture(128, 128, (ctx) => {
  radial(ctx, 64, 64, 64, 'rgba(255,255,255,0.65)', 'rgba(255,255,255,0)');
  radial(ctx, 64, 64, 27, 'white', 'rgba(255,255,255,0)');
});

export function glow(parent, color, x, y, z, width, height, opacity = 0.45) {
  const material = new T.SpriteMaterial({ map: flare, color, transparent: true, opacity,
    depthWrite: false, blending: T.AdditiveBlending });
  const lamp = new T.Sprite(material);
  lamp.scale.set(width, height, 1);
  lamp.position.set(x, y, z);
  parent.add(lamp);
  return lamp;
}

export function shadow(parent, x, y, z, w, d, opacity = 0.7) {
  const shadow = panel(parent, flare, w, d, x, y, z, 0, true);
  shadow.rotation.x = -Math.PI / 2;
  shadow.material.color.set(0x080716);
  shadow.material.opacity = opacity;
  return shadow;
}

export function disposeGroup(group) {
  group.removeFromParent();
  group.traverse((node) => {
    if (!node.isSprite) node.geometry?.dispose();
    if (node.material?.map && node.material.map !== flare) node.material.map.dispose();
    node.material?.dispose();
  });
}
