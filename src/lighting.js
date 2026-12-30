// Job Sim-style lighting: bright, warm, soft and a little toy-like.
// One warm key light makes the shadows, cool sky fill keeps the dark sides colourful,
// and a pink rim light lifts the edges of the cartoon shapes.
import * as THREE from 'three';

export function createLightingRig(scene, renderer = null) {
  if (renderer) {
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  }

  scene.background = new THREE.Color('#8fd7ff');
  scene.fog = new THREE.Fog('#c7e6ff', 64, 118);

  const hemi = new THREE.HemisphereLight(0xfff8ea, 0xffe6c8, 1.3);
  scene.add(hemi);

  const key = new THREE.DirectionalLight(0xfff0d4, 2.3);
  key.position.set(15, 30, 17);
  key.target.position.set(0, 0, -3);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -40;
  key.shadow.camera.right = 40;
  key.shadow.camera.top = 44;
  key.shadow.camera.bottom = -36;
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 125;
  key.shadow.bias = -0.0005;
  key.shadow.normalBias = 0.04;
  scene.add(key);
  scene.add(key.target);

  const fill = new THREE.DirectionalLight(0x9edcff, 0.78);
  fill.position.set(-16, 12, 20);
  scene.add(fill);

  const rim = new THREE.DirectionalLight(0xffd2e2, 0.42);
  rim.position.set(0, 9, -24);
  scene.add(rim);

  let time = 0;
  return {
    hemi,
    key,
    fill,
    rim,
    update(dt = 0) {
      time += dt;
      // A tiny breathing wobble in the warm key keeps the pastel room from feeling flat.
      key.intensity = 2.3 + Math.sin(time * 0.6) * 0.04;
      fill.intensity = 0.78 + Math.sin(time * 0.45 + 1.2) * 0.025;
    },
    dispose() {
      scene.remove(hemi, key, key.target, fill, rim);
      key.shadow.map?.dispose();
    }
  };
}
