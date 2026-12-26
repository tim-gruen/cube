/**
 * Does the browser draw with the graphics card, or does the processor do it
 * ("software")? The second is what a browser falls back to when graphics
 * acceleration is switched off or the driver is one it does not trust. The
 * cube's picture then costs ten times as much or more, and turns show up late.
 * Asked once, from a context made for that and given back.
 */

export interface Graphics {
  /** What the browser says it draws with; null: it does not say. */
  renderer: string | null;
  /** The processor draws; null: not told. */
  software: boolean | null;
}

const SOFTWARE = /swiftshader|llvmpipe|softpipe|swrast|basic render|software|\bwarp\b/i;

export const isSoftware = (renderer: string): boolean => SOFTWARE.test(renderer);

let known: Graphics | null = null;

function ask(): Graphics {
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    if (!gl) return { renderer: null, software: null };
    const more = gl.getExtension("WEBGL_debug_renderer_info");
    const renderer = String(gl.getParameter(more ? more.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || "");
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    // "WebKit WebGL", "Mozilla": the browser keeps it to itself.
    if (!renderer || /^(webkit webgl|mozilla)$/i.test(renderer)) return { renderer: null, software: null };
    return { renderer, software: isSoftware(renderer) };
  } catch {
    return { renderer: null, software: null };
  }
}

export const graphics = (): Graphics => (known ??= ask());
