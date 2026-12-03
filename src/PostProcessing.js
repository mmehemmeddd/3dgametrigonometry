import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

const ChromaticAberrationShader = {
  uniforms: {
    tDiffuse: { value: null },
    uAmount: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uAmount;
    varying vec2 vUv;

    void main() {
      if (uAmount <= 0.0001) {
        gl_FragColor = texture2D(tDiffuse, vUv);
        return;
      }
      vec2 dir = vUv - vec2(0.5);
      float dist = length(dir);
      vec2 offset = dir * (uAmount * dist * 1.8);

      float r = texture2D(tDiffuse, clamp(vUv + offset, 0.001, 0.999)).r;
      float g = texture2D(tDiffuse, vUv).g;
      float b = texture2D(tDiffuse, clamp(vUv - offset, 0.001, 0.999)).b;
      float a = texture2D(tDiffuse, vUv).a;
      gl_FragColor = vec4(r, g, b, a);
    }
  `,
};

/**
 * Kino səviyyəsində Post-Processing mühərriki:
 * - EffectComposer + RenderPass
 * - UnrealBloomPass (threshold: 0.85, strength: 0.6, radius: 0.4)
 * - Atəş və partlayış anında dinamik Chromatic Aberration
 * - ACESFilmicToneMapping + sRGB üçün OutputPass
 */
export class PostProcessingManager {
  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    this.aberrationAmount = 0;

    const width = window.innerWidth;
    const height = window.innerHeight;
    const pr = Math.min(window.devicePixelRatio, 1.5);

    this.composer = new EffectComposer(renderer);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(width, height);

    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, Math.floor(width * 0.5)), Math.max(1, Math.floor(height * 0.5))),
      0.20, // incə, gözü yormayan parıltı
      0.24, // radius
      1.45  // yalnız güclü partlayış/qığılcım parlasın, üçbucaq xətləri və halqalar yox
    );
    this.composer.addPass(this.bloomPass);

    this.chromaticPass = new ShaderPass(ChromaticAberrationShader);
    this.composer.addPass(this.chromaticPass);

    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);
  }

  /**
   * Snayper atışı və ya partlayış anında qısa müddətli Chromatic Aberration impulsu yaradır.
   */
  triggerAberration(strength = 0.006) {
    this.aberrationAmount = Math.max(this.aberrationAmount, strength);
  }

  resize(width, height) {
    this.composer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.composer.setSize(width, height);
    this.bloomPass.resolution.set(
      Math.max(1, Math.floor(width * 0.5)),
      Math.max(1, Math.floor(height * 0.5))
    );
  }

  render(deltaTime) {
    if (this.aberrationAmount > 0.0001) {
      this.aberrationAmount = THREE.MathUtils.lerp(
        this.aberrationAmount,
        0,
        Math.min(1, deltaTime * 9.5)
      );
      if (this.aberrationAmount < 0.0001) {
        this.aberrationAmount = 0;
      }
    }
    this.chromaticPass.uniforms.uAmount.value = this.aberrationAmount;
    this.composer.render();
  }
}
