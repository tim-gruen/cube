import { describe, expect, it } from "bun:test";
import { SKINS, type Skin, withFinish } from "@wodzik/cubecore/skin";
import { isSoftware } from "../services/graphics";
import { lightSkin } from "./lightSkin";

describe("lightSkin", () => {
  it("every skin keeps its stickers' colours, size and shape, and loses what costs", () => {
    for (const skin of [...Object.values(SKINS), withFinish(SKINS.default, "uv")] as Skin[]) {
      const before = JSON.stringify(skin);
      const light = lightSkin(skin);
      expect([light.pieces, light.models, light.stickers.cornerRound]).toEqual([undefined, undefined, undefined]);
      expect(Object.values(light.stickers.kinds ?? {}).some((k) => k && "dome" in k)).toBe(false);
      expect(light.stickers.finish).not.toBe("uv");
      for (const k of ["colors", "size", "shape", "paths", "thickness", "overlay"] as const) expect(light.stickers[k]).toEqual(skin.stickers[k] as never);
      expect([light.mask, light.hints, light.body, light.decals]).toEqual([skin.mask, skin.hints, skin.body, skin.decals]);
      expect(JSON.stringify(skin)).toBe(before);
      expect(lightSkin(skin)).toBe(light); // a new object would build the cube again
    }
  });
});

describe("isSoftware", () => {
  it("knows what draws without a graphics card", () => {
    for (const r of [
      "ANGLE (Microsoft, Microsoft Basic Render Driver (0x0000008C) Direct3D11 vs_5_0 ps_5_0, D3D11)",
      "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)",
      "llvmpipe (LLVM 15.0.7, 256 bits)",
      "Apple Software Renderer",
    ])
      expect(isSoftware(r)).toBe(true);
    for (const r of ["ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Ti (0x00002782) Direct3D11 vs_5_0 ps_5_0, D3D11)", "ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)", "Apple M2", "Adreno (TM) 740"]) expect(isSoftware(r)).toBe(false);
  });
});
