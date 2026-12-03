/**
 * Sadələşdirilmiş render: Bloom/Glow və Chromatic Aberration shader-ləri təhlükəsizlik
 * və performans üçün tamamilə çıxarılıb. Səhnə birbaşa renderer ilə çəkilir
 * (tone mapping və sRGB çevirməsini renderer özü edir).
 * API eynidir ki, digər fayllar dəyişmədən işləsin.
 */
export class PostProcessingManager {
  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
  }

  // Əvvəllər ekran effekti idi; indi heç nə etmir (təhlükəsiz no-op)
  triggerAberration() {}

  resize(width, height) {
    if (width > 0 && height > 0) {
      this.renderer.setSize(width, height);
    }
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}
