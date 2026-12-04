import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';

/**
 * Bütün real 3D modelləri (.glb), HDRI səmanı (.hdr) və PBR teksturalarını (.jpg)
 * ./assets/ qovluğundan paralel yükləyən modul.
 */
export async function loadGameAssets(renderer) {
  const gltfLoader = new GLTFLoader();
  const rgbeLoader = new RGBELoader();
  const texLoader = new THREE.TextureLoader();

  const loadGLTF = (url) =>
    new Promise((resolve, reject) => {
      gltfLoader.load(url, resolve, undefined, reject);
    });

  const loadHDR = (url) =>
    new Promise((resolve, reject) => {
      rgbeLoader.load(url, resolve, undefined, reject);
    });

  const loadTex = (url, isSRGB = false, repeatX = 1, repeatY = 1) =>
    new Promise((resolve, reject) => {
      texLoader.load(
        url,
        (tex) => {
          tex.wrapS = THREE.RepeatWrapping;
          tex.wrapT = THREE.RepeatWrapping;
          tex.repeat.set(repeatX, repeatY);
          tex.anisotropy = 8;
          if (isSRGB) {
            tex.colorSpace = THREE.SRGBColorSpace;
          }
          resolve(tex);
        },
        undefined,
        reject
      );
    });

  const [
    soldierGLTF,
    robotGLTF,
    hdrTexture,
    grassTex,
    brickDiffuse,
    brickBump,
    brickRoughness,
  ] = await Promise.all([
    loadGLTF('./assets/Soldier.glb').catch(() => null),
    loadGLTF('./assets/RobotExpressive.glb').catch(() => null),
    loadHDR('./assets/venice_sunset_1k.hdr').catch(() => null),
    loadTex('./assets/grasslight-big.jpg', true, 32, 32).catch(() => null),
    loadTex('./assets/brick_diffuse.jpg', true, 2, 1).catch(() => null),
    loadTex('./assets/brick_bump.jpg', false, 2, 1).catch(() => null),
    loadTex('./assets/brick_roughness.jpg', false, 2, 1).catch(() => null),
  ]);

  // HDRI mühit və əksetmə xəritəsi (PMREMGenerator — xəta olarsa səhnəni dayandırma)
  let envMap = null;
  if (hdrTexture && renderer) {
    try {
      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      pmremGenerator.compileEquirectangularShader();
      envMap = pmremGenerator.fromEquirectangular(hdrTexture).texture;
      hdrTexture.dispose();
      pmremGenerator.dispose();
    } catch {
      try {
        hdrTexture.dispose?.();
      } catch {}
      envMap = null;
    }
  }

  return {
    soldierGLTF,
    robotGLTF,
    envMap,
    textures: {
      grassTex,
      brickDiffuse,
      brickBump,
      brickRoughness,
    },
  };
}
