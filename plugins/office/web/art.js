import * as T from './vendor/three.js';

export const PALETTE = { opus: '#ff875e', sonnet: '#8e8aff', haiku: '#47dec2', fable: '#ff80bd', other: '#a0bdd7' };
export const hash = (text) => [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
// Every project keeps the same look on every visit: its name picks the theme.
export const THEMES = [
  { accent: '#ff8d64', sofa: 0xdf643c, cushion: 0xf48352, wall: 0x92573e, rug: '#222843', line: '#6184ab', sky: 'dusk' },
  { accent: '#4fe3c1', sofa: 0x1f7f78, cushion: 0x35a598, wall: 0x3f6660, rug: '#17323b', line: '#4fa39c', sky: 'night' },
  { accent: '#a493ff', sofa: 0x5b4bb0, cushion: 0x7b6ad6, wall: 0x54467d, rug: '#29234a', line: '#8577cf', sky: 'dusk' },
  { accent: '#ffc766', sofa: 0xb57a26, cushion: 0xdc9f42, wall: 0x7d5a32, rug: '#33291f', line: '#b1925b', sky: 'dawn' },
  { accent: '#ff86b4', sofa: 0xa93f69, cushion: 0xd0608b, wall: 0x7a4058, rug: '#371f36', line: '#b56a92', sky: 'dawn' },
  { accent: '#64b9ff', sofa: 0x2b62a3, cushion: 0x4a88cc, wall: 0x3c5777, rug: '#1a2b47', line: '#5b8fc4', sky: 'night' },
];
export const themeOf = (name) => hash(name) % THEMES.length;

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
    const map = node.material?.map;
    if (map && map !== flare && !map.userData.shared) map.dispose();
    node.material?.dispose();
  });
}
